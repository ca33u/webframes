import AppKit
import Testing
@testable import Web_Frames

@MainActor
@Suite("Comment replies")
struct CommentReplyTests {

    private func comment(_ id: String = "c1", text: String = "Is the title too big?") -> AnnotationModel {
        AnnotationModel(id: id, num: 1, frameId: "f1", xPct: 10, yPct: 10, color: "blue", comment: text,
                        resolved: false, edits: [:], frameUrl: nil, frameLabel: "Home", extras: [:])
    }

    private func document() throws -> WebFramesDocument {
        let doc = try PostLaunchWorkflowTests().document()
        doc.undoManager?.disableUndoRegistration()
        doc.workspace.createFrame(FrameModel(id: "f1", url: "about:blank", label: "Home", x: 0, y: 0, w: 390, h: 845, num: 1, isImage: false, filePath: nil))
        doc.workspace.createAnnotation(comment())
        doc.undoManager?.enableUndoRegistration()
        return doc
    }

    @Test func threadIsAppendedUndoableAndSaved() throws {
        let doc = try document()
        defer { doc.updateChangeCount(.changeCleared); doc.close() }
        let store = doc.workspace
        // One undo step per reply, as separate user actions would be.
        let undo = try #require(doc.undoManager)
        undo.groupsByEvent = false
        func step(_ body: () -> Void) { undo.beginUndoGrouping(); body(); undo.endUndoGrouping() }
        #expect(store.addReply(commentID: "c1", text: "   ", author: .user) == nil)
        #expect(store.addReply(commentID: "missing", text: "Hi", author: .user) == nil)
        var added: CommentReply?
        step { added = store.addReply(commentID: "c1", text: "Also check the subtitle", author: .user) }
        let mine = try #require(added)
        step { store.addReply(commentID: "c1", text: "Reduced the title to 28 pt; subtitle unchanged.", author: .agent, agentName: "Claude Code") }
        let replies = store.annotations[0].replies
        #expect(replies.map(\.displayAuthor) == ["You", "Claude Code"])
        #expect(replies.first?.id == mine.id)

        doc.undoManager?.undo()
        #expect(store.annotations[0].replies.count == 1)
        doc.undoManager?.redo()
        #expect(store.annotations[0].replies.count == 2)
        step { store.deleteReply(commentID: "c1", replyID: mine.id) }
        #expect(store.annotations[0].replies.map(\.author) == [.agent])

        undo.groupsByEvent = true
        let reloaded = WorkspaceStore()
        reloaded.apply(store.serialize())
        let saved = try #require(reloaded.annotations.first?.replies.first)
        #expect(saved.agentName == "Claude Code" && saved.text.hasPrefix("Reduced"))
        #expect(saved.createdAt != .distantPast)
    }

    @Test func agentRepliesNeedNoPermissionAndRetriesAreNotDuplicated() throws {
        let doc = try document()
        defer { doc.updateChangeCount(.changeCleared); doc.close() }
        let now = Date()
        let request = CommentsMCPInbox.Request(id: UUID().uuidString, deadline: now.timeIntervalSince1970 + 10,
            resolved: false, comments: [],
            reply: .init(commentID: "c1", text: "Yes — reduced it to 28 pt.", agentName: "claude-code"))
        try CommentsMCPInbox.apply(request, to: doc, allowed: false, imagesAllowed: false, now: now)
        try CommentsMCPInbox.apply(request, to: doc, allowed: false, imagesAllowed: false, now: now)
        let replies = doc.workspace.annotations[0].replies
        #expect(replies.count == 1)
        #expect(replies.first?.author == .agent && replies.first?.agentName == "Claude Code")

        let unknown = CommentsMCPInbox.Request(id: UUID().uuidString, deadline: now.timeIntervalSince1970 + 10,
            resolved: false, comments: [], reply: .init(commentID: "gone", text: "Hi"))
        #expect(throws: (any Error).self) { try CommentsMCPInbox.apply(unknown, to: doc, allowed: false, now: now) }
        let empty = CommentsMCPInbox.Request(id: UUID().uuidString, deadline: now.timeIntervalSince1970 + 10,
            resolved: false, comments: [], reply: .init(commentID: "c1", text: "  "))
        #expect(throws: (any Error).self) { try CommentsMCPInbox.apply(empty, to: doc, allowed: false, now: now) }

        #expect(CommentsMCPInbox.agentName("codex-mcp-client") == "Codex")
        #expect(CommentsMCPInbox.agentName("my_tool-x") == "My Tool X")
        #expect(CommentsMCPInbox.agentName(nil) == "Agent")
    }

    @Test func agentContextCopiedTextAndPanelShowTheThread() {
        var ann = comment()
        ann.replies = [CommentReply(id: "r1", author: .user, text: "Also the subtitle?", createdAt: Date()),
                       CommentReply(id: "r2", author: .agent, agentName: "Codex", text: "Subtitle left as is.", createdAt: Date())]
        let frame = FrameModel(id: "f1", url: "about:blank", label: "Home", x: 0, y: 0, w: 390, h: 845, num: 1, isImage: false, filePath: nil)
        let context = CodexCommentContextBuilder.make(annotations: [ann], frames: [frame])
        #expect(context.comments.first?.thread == ["User: Also the subtitle?", "Codex: Subtitle left as is."])
        let text = AnnotationCopyFormatter.fullText(annotations: [ann], frames: [frame])
        #expect(text.contains("↳ User: Also the subtitle?") && text.contains("↳ Codex: Subtitle left as is."))
        let info = AnnotationInfo.from(annotation: ann, frame: frame)
        #expect(info.replyCount == 2 && info.lastReplyAuthor == "Codex")
    }

    @Test func fixNotesDecodeFromTheAgentProposal() throws {
        let json = #"{"summary":"s","addressedCommentIDs":["c1"],"commentNotes":[{"id":"c1","note":"Done."}],"files":[]}"#
        let proposal = try JSONDecoder().decode(CodexCommentFixProposal.self, from: Data(json.utf8))
        #expect(proposal.commentNotes == [CodexCommentNote(id: "c1", note: "Done.")])
        let old = try JSONDecoder().decode(CodexCommentFixProposal.self, from: Data(#"{"summary":"s","addressedCommentIDs":[],"files":[]}"#.utf8))
        #expect(old.commentNotes == nil)
    }

    @Test func replyRowTrashButtonDeletesTheReply() throws {
        let row = CommentReplyRow(reply: CommentReply(id: "r9", author: .agent, agentName: "Codex", text: "Done.", createdAt: Date()))
        var deleted: String?
        row.onDelete = { deleted = $0 }
        func find(_ v: NSView) -> NSButton? {
            if let b = v as? NSButton, b.accessibilityIdentifier() == "commentReplyDelete" { return b }
            for sub in v.subviews { if let b = find(sub) { return b } }
            return nil
        }
        let trash = try #require(find(row))
        #expect(trash.isHidden)   // shown on hover
        trash.performClick(nil)
        #expect(deleted == "r9")
    }
}
