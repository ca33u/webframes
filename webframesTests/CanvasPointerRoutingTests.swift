import AppKit
import Testing
@testable import Web_Frames

@Suite("Canvas pointer routing") @MainActor
struct CanvasPointerRoutingTests {
    private func fixture(sourceImage: Bool = false) throws -> (WebFramesDocument, DocumentWindowController, FrameCardView) {
        let doc = try PostLaunchWorkflowTests().document()
        doc.undoManager?.disableUndoRegistration()
        for (id, x) in [("source", CGFloat(100)), ("target", CGFloat(500))] {
            doc.workspace.createFrame(FrameModel(id: id, url: "about:blank", label: id,
                x: x, y: 130, w: 240, h: 220, num: 1, isImage: sourceImage && id == "source", filePath: nil))
        }
        doc.undoManager?.enableUndoRegistration()
        let controller = DocumentWindowController(document: doc)
        controller.window?.contentView?.layoutSubtreeIfNeeded()
        let host = controller.canvasHost
        // Frame creation fades in asynchronously. Test visible, selected
        // controls without depending on the window server's animation clock.
        host.bridge.setAllFramesVisible(true)
        host.setFrameSelection(["source"])
        let card = try #require(host.frameLayer.subviews.compactMap { $0 as? FrameCardView }.first { $0.id == "source" })
        try #require(!card.chromeHost.isHidden)
        card.chromeHost.alphaValue = 1
        return (doc, controller, card)
    }

    @MainActor private final class Pointer {
        let controller: DocumentWindowController
        private var target: NSView?
        var targetClass: String { target.map { String(describing: type(of: $0)) } ?? "nil" }
        init(_ controller: DocumentWindowController) { self.controller = controller }
        func loseSubviewTracking() { target = nil }

        func send(_ type: NSEvent.EventType, at point: NSPoint) throws {
            let window = try #require(controller.window)
            let event = try #require(NSEvent.mouseEvent(with: type, location: point, modifierFlags: [],
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                context: nil, eventNumber: 1, clickCount: 1, pressure: type == .leftMouseUp ? 0 : 1))
            // Run the production window monitor's gate before delivery to
            // AppKit's actual hit target. Retain that target across the drag
            // as NSWindow does, without depending on application activation.
            let host = controller.canvasHost
            let owned = host.frameDragState != nil || host.frameResizeState != nil || host.linkDragState != nil
            let forwarded = controller.handleCanvasPanDrag(event) != nil
            if target != nil { #expect(forwarded || owned, "Canvas swallowed \(type) from \(targetClass)") }
            guard forwarded else {
                if type == .leftMouseUp { target = nil }
                return
            }
            switch type {
            case .leftMouseDown:
                let root = try #require(window.contentView)
                target = root.hitTest(root.convert(root.convert(point, from: nil), to: root.superview))
                target?.mouseDown(with: event)
            case .leftMouseDragged: target?.mouseDragged(with: event)
            case .leftMouseUp: target?.mouseUp(with: event); target = nil
            default: break
            }
        }
    }

    @Test(arguments: ["left", "right", "top", "bottom"])
    func linkHandlesKeepTheirDrag(side: String) throws {
        let (doc, controller, card) = try fixture()
        defer { controller.close(); doc.updateChangeCount(.changeCleared); doc.close() }
        let pointer = Pointer(controller)
        let host = controller.canvasHost
        let local: NSPoint
        switch side {
        case "left": local = NSPoint(x: 0, y: card.bounds.midY)
        case "right": local = NSPoint(x: card.bounds.maxX, y: card.bounds.midY)
        case "top": local = NSPoint(x: card.bounds.midX, y: 2)
        default: local = NSPoint(x: card.bounds.midX, y: card.bounds.maxY - 2)
        }
        let start = card.convert(local, to: nil)
        #expect(host.frameCardId(at: host.convert(start, from: nil)) == "source")
        try pointer.send(.leftMouseDown, at: start)
        #expect(pointer.targetClass == "LinkHandleView")
        #expect(!host.isMarqueeSelecting)
        #expect(host.linkDragState?.fromId == "source")
        #expect(host.linkDragState?.fromSide.rawValue == side)
        let target = try #require(host.frameLayer.subviews.compactMap { $0 as? FrameCardView }.first { $0.id == "target" })
        let end = target.convert(NSPoint(x: 10, y: target.bounds.midY), to: nil)
        try pointer.send(.leftMouseDragged, at: end)
        try pointer.send(.leftMouseUp, at: end)
        #expect(host.linkDragState == nil)
        #expect(doc.workspace.links.count == 1)
        #expect(doc.workspace.links.first?.fromId == "source")
        #expect(doc.workspace.links.first?.toId == "target")
    }

    @Test(arguments: ["bottom", "corner"])
    func resizeGripsKeepTheirDrag(mode: String) throws {
        let (doc, controller, card) = try fixture()
        defer { controller.close(); doc.updateChangeCount(.changeCleared); doc.close() }
        let pointer = Pointer(controller)
        let host = controller.canvasHost
        let local = mode == "bottom"
            ? NSPoint(x: card.bounds.midX, y: card.bounds.maxY + 6)
            : NSPoint(x: card.bounds.maxX - 9, y: card.bounds.maxY - 9)
        let start = card.convert(local, to: nil)
        #expect(host.frameCardId(at: host.convert(start, from: nil)) == "source")
        try pointer.send(.leftMouseDown, at: start)
        #expect(!host.isMarqueeSelecting)
        #expect(host.frameResizeState?.id == "source")
        let end = NSPoint(x: start.x + 40, y: start.y - 60)
        try pointer.send(.leftMouseDragged, at: end)
        try pointer.send(.leftMouseUp, at: end)
        #expect(host.frameResizeState == nil)
        #expect(doc.workspace.frame(id: "source")?.h == 280)
        #expect(doc.workspace.frame(id: "source")?.w == (mode == "bottom" ? 240 : 280))
    }

    @Test func emptyChromePaddingStillStartsMarquee() throws {
        let (doc, controller, card) = try fixture()
        defer { controller.close(); doc.updateChangeCount(.changeCleared); doc.close() }
        let pointer = Pointer(controller)
        let host = controller.canvasHost
        let start = card.convert(NSPoint(x: -30, y: card.bounds.midY), to: nil)
        #expect(host.frameCardId(at: host.convert(start, from: nil)) == nil)
        try pointer.send(.leftMouseDown, at: start)
        #expect(host.isMarqueeSelecting)
        try pointer.send(.leftMouseUp, at: start)
        #expect(!host.isMarqueeSelecting)
    }

    @Test(arguments: [CGFloat(0.5), 1, 1.75])
    func linkPreviewFollowsPointerInCanvasCoordinates(scale: CGFloat) throws {
        let (doc, controller, card) = try fixture()
        defer { controller.close(); doc.updateChangeCount(.changeCleared); doc.close() }
        let host = controller.canvasHost
        doc.workspace.setViewport(ViewportModel(scale: scale, panX: 35, panY: 45))
        controller.window?.contentView?.layoutSubtreeIfNeeded()
        let pointer = Pointer(controller)
        let start = card.convert(NSPoint(x: card.bounds.maxX, y: card.bounds.midY), to: nil)
        try pointer.send(.leftMouseDown, at: start)
        for world in [CGPoint(x: 410, y: 400), CGPoint(x: 390, y: 40)] {
            let point = host.frameLayer.convert(NSPoint(x: world.x * scale + 35, y: world.y * scale + 45), to: nil)
            try pointer.send(.leftMouseDragged, at: point)
            let preview = try #require(host.linkDragState)
            #expect(preview.targetId == nil)
            #expect(abs(preview.currentWorld.x - world.x) < 0.01)
            #expect(abs(preview.currentWorld.y - world.y) < 0.01)
        }
        // Drop on a different row, through the sidebar offset and zoom.
        doc.workspace.moveFrame(id: "target", to: CGPoint(x: 500, y: 270))
        let target = try #require(host.frameLayer.subviews.compactMap { $0 as? FrameCardView }.first { $0.id == "target" })
        let end = target.convert(NSPoint(x: 8, y: 40), to: nil)
        try pointer.send(.leftMouseUp, at: end)
        #expect(doc.workspace.links.first?.toId == "target")
    }

    @Test(arguments: [CGFloat(0.5), 1, 1.75], ["header", "title", "image"])
    func frameDragUsesReleasePositionAndSurvivesLostSubviewTracking(scale: CGFloat, surface: String) throws {
        let (doc, controller, card) = try fixture(sourceImage: surface == "image")
        defer { controller.close(); doc.updateChangeCount(.changeCleared); doc.close() }
        let host = controller.canvasHost
        let undo = try #require(doc.undoManager)
        undo.groupsByEvent = false
        // Keep snapping targets away: this checks exact pointer displacement;
        // FrameSnappingTests independently covers magnetic attraction.
        undo.disableUndoRegistration()
        doc.workspace.moveFrame(id: "target", to: CGPoint(x: 2000, y: 2000))
        undo.enableUndoRegistration()
        doc.workspace.setViewport(ViewportModel(scale: scale, panX: 15, panY: 25))
        controller.window?.contentView?.layoutSubtreeIfNeeded()
        let pointer = Pointer(controller)
        let local = surface == "image" ? NSPoint(x: 70, y: 90) : NSPoint(x: surface == "header" ? 4 : 40, y: 15)
        let start = card.convert(local, to: nil)
        try pointer.send(.leftMouseDown, at: start)
        #expect(host.frameDragState?.id == "source")
        #expect(NSCursor.current == .closedHand)
        // Continue through the window monitor alone: the original hit view
        // can lose AppKit tracking when its chrome or embedded web view changes.
        pointer.loseSubviewTracking()
        let middle = NSPoint(x: start.x + 80, y: start.y - 55)
        try pointer.send(.leftMouseDragged, at: middle)
        #expect(abs((host.frameDragState?.currentX ?? 0) - (100 + 80 / scale)) < 0.01)
        #expect(abs((host.frameDragState?.currentY ?? 0) - (130 + 55 / scale)) < 0.01)
        #expect(NSCursor.current == .closedHand)
        let end = NSPoint(x: start.x + 110, y: start.y - 95)
        undo.beginUndoGrouping()
        try pointer.send(.leftMouseUp, at: end)
        undo.endUndoGrouping()
        #expect(host.frameDragState == nil)
        #expect(abs((doc.workspace.frame(id: "source")?.x ?? 0) - (100 + 110 / scale)) < 0.01)
        #expect(abs((doc.workspace.frame(id: "source")?.y ?? 0) - (130 + 95 / scale)) < 0.01)
        #expect(NSCursor.current != .closedHand)
        let actual = card.convert(local, to: nil)
        #expect(abs(actual.x - end.x) < 0.01)
        #expect(abs(actual.y - end.y) < 0.01)
        undo.undo()
        #expect(doc.workspace.frame(id: "source")?.x == 100)
        #expect(doc.workspace.frame(id: "source")?.y == 130)
    }

    /// Reported 18.10: add screenshots, switch to comment mode, write a
    /// comment, switch back to Select — the frame would not grab. Placing
    /// the comment rewrote every card's chrome with comment mode on (header
    /// and image drags off) and leaving the mode did not rewrite it back.
    @Test(arguments: ["header", "image"])
    func framesDragAgainAfterPlacingACommentAndLeavingCommentMode(surface: String) throws {
        let (doc, controller, card) = try fixture(sourceImage: surface == "image")
        defer { controller.close(); doc.updateChangeCount(.changeCleared); doc.close() }
        let host = controller.canvasHost
        host.performDockAction(.toggleAnnotation)
        #expect(host.annotationMode)
        doc.workspace.createAnnotation(AnnotationModel(id: "c1", num: 1, frameId: "source", xPct: 20, yPct: 30,
            color: "blue", comment: "Bigger title", resolved: false, edits: [:], frameUrl: nil, frameLabel: "source"))
        host.performDockAction(.selectCursor)
        #expect(!host.annotationMode)
        host.setFrameSelection(["source"])

        let pointer = Pointer(controller)
        let local = surface == "image" ? NSPoint(x: 70, y: 90) : NSPoint(x: 4, y: 15)
        let start = card.convert(local, to: nil)
        try pointer.send(.leftMouseDown, at: start)
        #expect(host.frameDragState?.id == "source", "\(surface) did not start a frame drag")
        try pointer.send(.leftMouseUp, at: start)
    }

    @Test func losingWindowFocusCancelsCardGesturesAndReleasesCursor() throws {
        let (doc, controller, card) = try fixture()
        defer { controller.close(); doc.updateChangeCount(.changeCleared); doc.close() }
        let host = controller.canvasHost
        let pointer = Pointer(controller)
        let start = card.convert(NSPoint(x: 40, y: 15), to: nil)
        try pointer.send(.leftMouseDown, at: start)
        try pointer.send(.leftMouseDragged, at: NSPoint(x: start.x + 70, y: start.y - 45))
        controller.windowDidResignKey(Notification(name: NSWindow.didResignKeyNotification))
        #expect(host.frameDragState == nil)
        #expect(host.frameSnapGuides.isEmpty)
        #expect(NSCursor.current != .closedHand)
        #expect(doc.workspace.frame(id: "source")?.x == 100)
        #expect(doc.workspace.frame(id: "source")?.y == 130)
        // The next press must work, rather than inherit an old anchor or shield.
        try pointer.send(.leftMouseDown, at: start)
        #expect(host.frameDragState?.id == "source")
        try pointer.send(.leftMouseUp, at: start)
        let linkStart = card.convert(NSPoint(x: card.bounds.maxX, y: card.bounds.midY), to: nil)
        try pointer.send(.leftMouseDown, at: linkStart)
        #expect(host.linkDragState != nil)
        controller.windowDidResignKey(Notification(name: NSWindow.didResignKeyNotification))
        #expect(host.linkDragState == nil)
        #expect(doc.workspace.links.isEmpty)
    }

    private func descendants(of view: NSView) -> [NSView] {
        view.subviews.flatMap { [$0] + descendants(of: $0) }
    }

    @Test func commentEditorMovesWithPointerAndKeepsDraft() throws {
        let (doc, controller, _) = try fixture()
        defer { controller.close(); doc.updateChangeCount(.changeCleared); doc.close() }
        let host = controller.canvasHost
        let modal = PinEditorModal(frame: host.bounds)
        host.addSubview(modal)
        NSLayoutConstraint.activate([
            modal.leadingAnchor.constraint(equalTo: host.leadingAnchor),
            modal.trailingAnchor.constraint(equalTo: host.trailingAnchor),
            modal.topAnchor.constraint(equalTo: host.topAnchor),
            modal.bottomAnchor.constraint(equalTo: host.bottomAnchor)
        ])
        modal.present(PinEditPayload(id: "draft", num: 1, color: "blue", comment: "Keep this draft",
            elementLabel: "Button", screenshot: nil, computedStyles: [:], edits: [:], isNew: false))
        controller.window?.contentView?.layoutSubtreeIfNeeded()
        let handle = try #require(descendants(of: modal).compactMap { $0 as? CommentDragHandleView }.first)
        let initial = handle.convert(NSPoint(x: handle.bounds.midX, y: handle.bounds.midY), to: nil)
        let window = try #require(controller.window)
        func event(_ type: NSEvent.EventType, _ point: NSPoint) throws -> NSEvent {
            try #require(NSEvent.mouseEvent(with: type, location: point, modifierFlags: [], timestamp: 1,
                windowNumber: window.windowNumber, context: nil,
                eventNumber: 1, clickCount: 1, pressure: type == .leftMouseUp ? 0 : 1))
        }
        handle.mouseDown(with: try event(.leftMouseDown, initial))
        #expect(NSCursor.current == .closedHand)
        for delta in [NSPoint(x: 45, y: -60), NSPoint(x: -35, y: 50), .zero] {
            let point = NSPoint(x: initial.x + delta.x, y: initial.y + delta.y)
            handle.mouseDragged(with: try event(.leftMouseDragged, point))
            controller.window?.contentView?.layoutSubtreeIfNeeded()
            let actual = handle.convert(NSPoint(x: handle.bounds.midX, y: handle.bounds.midY), to: nil)
            #expect(abs(actual.x - point.x) < 0.01)
            #expect(abs(actual.y - point.y) < 0.01)
            #expect(NSCursor.current == .closedHand)
        }
        let release = NSPoint(x: initial.x + 12, y: initial.y - 10)
        handle.mouseUp(with: try event(.leftMouseUp, release))
        controller.window?.contentView?.layoutSubtreeIfNeeded()
        let final = handle.convert(NSPoint(x: handle.bounds.midX, y: handle.bounds.midY), to: nil)
        #expect(abs(final.x - release.x) < 0.01)
        #expect(abs(final.y - release.y) < 0.01)
        #expect(NSCursor.current != .closedHand)
        let text = descendants(of: modal).compactMap { $0 as? NSTextView }.first
        #expect(text?.string == "Keep this draft")
        modal.dismiss(animated: false)
    }

    /// Holding the wheel button is a temporary hand: it pans from anywhere
    /// on the canvas, frames included, without Space or the V lock.
    @Test func wheelButtonPansCanvasEvenOverAFrame() throws {
        let (doc, controller, card) = try fixture()
        defer { controller.close(); doc.updateChangeCount(.changeCleared); doc.close() }
        let host = controller.canvasHost
        doc.workspace.setViewport(ViewportModel(scale: 1, panX: 15, panY: 25))
        controller.window?.contentView?.layoutSubtreeIfNeeded()
        let window = try #require(controller.window)
        func send(_ type: NSEvent.EventType, _ point: NSPoint) throws -> Bool {
            var event = try #require(NSEvent.mouseEvent(with: type, location: point, modifierFlags: [],
                timestamp: 1, windowNumber: window.windowNumber, context: nil,
                eventNumber: 1, clickCount: 1, pressure: 1))
            // Synthetic "other" events report button 0; hardware wheel clicks report 2.
            if [.otherMouseDown, .otherMouseDragged, .otherMouseUp].contains(type) {
                let cg = try #require(event.cgEvent)
                cg.setIntegerValueField(.mouseEventButtonNumber, value: 2)
                event = try #require(NSEvent(cgEvent: cg))
            }
            return controller.handleCanvasPanDrag(event) == nil
        }
        let start = card.convert(NSPoint(x: 70, y: 90), to: nil)
        #expect(try send(.otherMouseDown, start))
        #expect(host.isMiddlePanDragging)
        #expect(NSCursor.current == .closedHand)
        #expect(!host.panCursorShield.isHidden)
        // The left button cannot hijack or end the wheel-button pan.
        #expect(try send(.leftMouseDown, start))
        #expect(try send(.leftMouseUp, start))
        #expect(host.isMiddlePanDragging && host.frameDragState == nil)
        #expect(try send(.otherMouseDragged, NSPoint(x: start.x + 40, y: start.y - 30)))
        #expect(doc.workspace.viewport.panX == 55)
        #expect(doc.workspace.viewport.panY == 55)
        #expect(try send(.otherMouseUp, NSPoint(x: start.x + 60, y: start.y - 50)))
        #expect(!host.isPanDragging)
        #expect(doc.workspace.viewport.panX == 75)
        #expect(doc.workspace.viewport.panY == 75)
        #expect(host.panCursorShield.isHidden)
        #expect(NSCursor.current != .closedHand)
        #expect(doc.workspace.frame(id: "source")?.x == 100)
    }

}
