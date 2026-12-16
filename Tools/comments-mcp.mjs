import {setCommentStatus, replyToComment, updateFrameImage, captureSimulatorFrame, captureSimulatorFrames, storedImage} from './comments-mutations.mjs';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {createHash} from 'node:crypto';

const DEFAULT_PROJECTS_DIR = path.join(
  homedir(), 'Library', 'Application Support', 'Web Frames', 'Projects'
);

function argument(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const scopedProject = argument('--project') || process.env.WEBFRAMES_PROJECT;
const projectsDir = process.env.WEBFRAMES_PROJECTS_DIR || DEFAULT_PROJECTS_DIR;

const pageProperties = {
  limit: {type: 'integer', minimum: 1, maximum: 200, default: 100, description: 'Maximum items per page. Responses also have a byte budget.'},
  cursor: {type: 'string', maxLength: 1024, description: 'Opaque nextCursor from pagination. Omit for the first page; restart if saved data changes.'},
};
const listSchema = {type: 'object', properties: pageProperties, additionalProperties: false};

function paginate(items, args, scope, snapshot, map = item => item) {
  const limit = args.limit ?? 100;
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error('limit must be an integer from 1 to 200');
  const stamp = createHash('sha256').update(scope + '\n' + snapshot).digest('hex');
  let offset = 0;
  if (args.cursor !== undefined) {
    try {
      if (typeof args.cursor !== 'string' || args.cursor.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(args.cursor)) throw new Error();
      const cursor = JSON.parse(Buffer.from(args.cursor, 'base64url').toString());
      if (cursor.stamp !== stamp || !Number.isSafeInteger(cursor.offset) || cursor.offset < 0 || cursor.offset > items.length) throw new Error();
      offset = cursor.offset;
    } catch { throw new Error('Invalid or stale cursor. Restart this list without cursor; use the same tool, project and filters.'); }
  }
  const values = []; let bytes = 0;
  for (const item of items.slice(offset, offset + limit)) {
    let value = map(item);
    let size = Buffer.byteLength(JSON.stringify(value));
    if (size > 96_000) {
      value = {id: value.id, detailsOmitted: true, message: 'Item exceeds the list budget. Read this id with get_comment, get_frame or get_section.'};
      size = Buffer.byteLength(JSON.stringify(value));
    }
    if (values.length && bytes + size > 96_000) break;
    values.push(value); bytes += size;
  }
  const nextOffset = offset + values.length;
  return {values, pagination: {total: items.length, returned: values.length, limit,
    nextCursor: nextOffset < items.length ? Buffer.from(JSON.stringify({stamp, offset: nextOffset})).toString('base64url') : null}};
}

const projectProperty = {
  type: 'string',
  description: 'Project id from list_projects. Optional when this server is scoped to one project.',
};

const tools = [
  {
    name: 'capture_simulator_frames',
    description: 'Sequentially refresh 1–20 image frames using their user-saved native iOS/Android recipes. Requires the project open and Allow agents to capture simulator screens. Successful captures apply together with one Undo; individual failures keep old images and return per-frame errors. Cancellation or expiry before apply discards the batch. May build and update-install apps using saved build settings and separately authorized local projects, then launch apps and run saved actions; cannot override recipes or build commands. Allow up to 15 minutes; split larger boards into batches.',
    inputSchema: {type: 'object', properties: {project: projectProperty, frame_ids: {type: 'array', items: {type: 'string', minLength: 1, maxLength: 200}, minItems: 1, maxItems: 20, uniqueItems: true}}, required: ['frame_ids'], additionalProperties: false},
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false},
  },
  {
    name: 'capture_simulator_frame',
    description: 'Run the frame’s saved native iOS Simulator or Android Emulator capture recipe in Web Frames and replace its screenshot, preserving comments and links with Undo. Requires the project open and Allow agents to capture simulator screens enabled. Uses local Xcode or Android SDK/JDK; no tapflow, account or external service. May build and update-install the app using saved settings and separate local project permission, then launch it and execute the user-saved tap/type/swipe steps. Cannot supply or override a recipe. First run builds the bundled runner; allow up to 15 minutes.',
    inputSchema: {type: 'object', properties: {project: projectProperty, frame_id: {type: 'string'}}, required: ['frame_id'], additionalProperties: false},
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false},
  },
  {
    name: 'list_sections',
    description: 'List user-collected variant pools: section id, name, agent task, member frame ids and the user-chosen reference. A missing or moved reference is unavailable; never choose a replacement automatically.',
    inputSchema: {type: 'object', properties: {project: projectProperty, ...pageProperties}, additionalProperties: false},
    annotations: {readOnlyHint: true},
  },
  {
    name: 'get_section',
    description: 'Read one section task and reference, with a page of member frame ids.',
    inputSchema: {type: 'object', properties: {project: projectProperty, id: {type: 'string', minLength: 1, maxLength: 200}, ...pageProperties}, required: ['id'], additionalProperties: false},
    annotations: {readOnlyHint: true},
  },
  {
    name: 'update_frame_image',
    description: 'Replace an existing image frame with a fresh PNG or JPEG screenshot from an absolute local file path (up to 8 MiB). Capture the correct screen using your own simulator/emulator tools first. Requires the project open and Allow agents to update frame images enabled. Preserves frame geometry, links and original comment screenshots; supports Undo. Does not resolve comments, build or launch apps.',
    inputSchema: {type: 'object', properties: {project: projectProperty, frame_id: {type: 'string', minLength: 1, maxLength: 200}, image_path: {type: 'string', minLength: 1}}, required: ['frame_id', 'image_path'], additionalProperties: false},
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: true},
  },
  {
    name: 'list_frames',
    description: 'List saved frames and their ids, types, sizes, image hashes and screen recipes (flow/deeplink). Use get_frame to inspect current pixels, or frame.id from a comment to update its image.',
    inputSchema: {type: 'object', properties: {project: projectProperty, ...pageProperties}, additionalProperties: false},
    annotations: {readOnlyHint: true},
  },
  {
    name: 'get_frame',
    description: 'Read a saved frame and its current image as MCP image content when available. Comment screenshots remain the original evidence; use this tool to inspect an updated image frame.',
    inputSchema: {type: 'object', properties: {project: projectProperty, frame_id: {type: 'string', minLength: 1, maxLength: 200}}, required: ['frame_id'], additionalProperties: false},
    annotations: {readOnlyHint: true},
  },
  {
    name: 'reply_to_comment',
    description: 'Reply in a comment\'s thread: answer the user\'s question, or report what you changed, what you did not change and why. The reply is attributed to you, saved by the open Web Frames project and can be undone by the user. It does not resolve the comment or edit source code. Read list_comments first; awaitingReply marks threads where the user wrote last.',
    inputSchema: {type: 'object', properties: {project: projectProperty, id: {type: 'string', minLength: 1, maxLength: 200}, text: {type: 'string', minLength: 1, maxLength: 4000}}, required: ['id', 'text'], additionalProperties: false},
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: false},
  },
  {
    name: 'set_comment_status',
    description: 'Resolve or reopen 1–100 comments after verifying the requested work. Requires the project open in Web Frames and the user-enabled Allow agents to resolve comments setting. Changes are saved by the app and can be undone. Does not edit source code.',
    inputSchema: {type: 'object', properties: {project: projectProperty, ids: {type: 'array', minItems: 1, maxItems: 100, items: {type: 'string'}}, resolved: {type: 'boolean'}}, required: ['ids', 'resolved'], additionalProperties: false},
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: true},
  },
  {
    name: 'list_projects',
    description: 'List Web Frames projects and their unresolved comment counts.',
    inputSchema: listSchema,
    annotations: {readOnlyHint: true},
  },
  {
    name: 'list_comments',
    description: 'List comments with frame, URL, viewport, selector and source-root context. Screenshot data is omitted; use get_comment for one comment.',
    inputSchema: {
      type: 'object',
      properties: {
        project: projectProperty,
        ...pageProperties,
        status: {type: 'string', enum: ['open', 'resolved', 'all'], default: 'open'},
      },
      additionalProperties: false,
    },
    annotations: {readOnlyHint: true},
  },
  {
    name: 'get_comment',
    description: 'Read one comment and its full element context. Returns its attached screenshot as an MCP image when available.',
    inputSchema: {
      type: 'object',
      properties: {
        project: projectProperty,
        id: {type: 'string', minLength: 1, maxLength: 200},
      },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: {readOnlyHint: true},
  },
  {
    name: 'get_agent_brief',
    description: 'Build a compact implementation brief from a page of unresolved comments and section tasks in one Web Frames project.',
    inputSchema: {
      type: 'object',
      properties: {project: projectProperty, ...pageProperties, section_cursor: pageProperties.cursor},
      additionalProperties: false,
    },
    annotations: {readOnlyHint: true},
  },
];

function projectFiles() {
  if (scopedProject) return [path.resolve(scopedProject)];
  try {
    return readdirSync(projectsDir)
      .filter(name => name.endsWith('.webframes'))
      .map(name => path.join(projectsDir, name));
  } catch {
    return [];
  }
}

function readProject(file) {
  const resolved = path.resolve(file);
  if (!resolved.endsWith('.webframes')) throw new Error('Expected a .webframes project file');
  // Web Frames 1.0.2+ saves a package: <name>.webframes/document.json with
  // screenshots under images/. 1.0.1 and earlier wrote one JSON file.
  const isPackage = statSync(resolved).isDirectory();
  const documentFile = isPackage ? path.join(resolved, 'document.json') : resolved;
  const raw = readFileSync(documentFile, 'utf8');
  const data = JSON.parse(raw);
  const projectMap = data.projectMap || {};
  const annotations = Array.isArray(data.annotations) ? data.annotations : [];
  const frames = Array.isArray(data.frames) ? data.frames : [];
  const byFrame = new Map(frames.map(frame => [frame.id, frame]));
  // Sections name canvas areas ("Onboarding", "Settings"). A frame belongs
  // to the smallest section containing its card's center, as in the app.
  const num = v => (Number.isFinite(v) ? v : NaN);
  const sections = (Array.isArray(data.sections) ? data.sections : [])
    .filter(s => s && typeof s.name === 'string' && [s.x, s.y, s.w, s.h].every(v => Number.isFinite(num(v))))
    .sort((a, b) => a.w * a.h - b.w * b.h);
  const sectionOf = new Map();
  const sectionIdOf = new Map();
  for (const frame of frames) {
    const cx = num(frame.x) + (num(frame.w) + 2) / 2, cy = num(frame.y) + (num(frame.h) + 35) / 2;
    const s = sections.find(s => cx >= s.x && cx <= s.x + s.w && cy >= s.y && cy <= s.y + s.h);
    if (s) {
      sectionOf.set(frame.id, s.name.slice(0, 200));
      sectionIdOf.set(frame.id, s.id);
    }
  }
  return {
    id: path.basename(resolved, '.webframes'),
    file: resolved,
    modifiedAt: statSync(documentFile).mtime.toISOString(),
    revision: createHash('sha256').update(raw).digest('hex'),
    name: typeof data.name === 'string' && data.name ? data.name : 'Untitled',
    sourceRoot: typeof projectMap.rootPath === 'string' ? projectMap.rootPath : '',
    framework: typeof projectMap.framework === 'string' ? projectMap.framework : '',
    annotations,
    byFrame,
    sectionOf,
    sectionIdOf,
    sections,
    packageRoot: isPackage ? resolved : null,
  };
}

function loadProjects() {
  if (scopedProject) {
    try { return [readProject(path.resolve(scopedProject))]; }
    catch { throw new Error('The selected Web Frames board is missing or unreadable. Open the board or configure MCP again.'); }
  }
  return projectFiles().flatMap(file => {
    try { return [readProject(file)]; }
    catch { return []; }
  }).sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt) || a.id.localeCompare(b.id));
}

function selectProject(project) {
  const projects = loadProjects();
  if (!projects.length) throw new Error('No saved Web Frames projects were found');
  if (scopedProject) return projects[0];
  if (project) {
    const match = projects.find(item => item.id === project || item.file === path.resolve(project));
    if (!match) throw new Error('Unknown Web Frames project. Call list_projects first.');
    return match;
  }
  if (projects.length === 1) return projects[0];
  throw new Error('Choose a project id from list_projects');
}

function elementContext(annotation) {
  const element = annotation?.element && typeof annotation.element === 'object'
    ? annotation.element : {};
  return {
    selector: element.selector || element.path || element.tagName || '—',
    tagName: element.tagName || '',
    text: typeof element.text === 'string' ? element.text.slice(0, 500) : '',
    component: element.component || '',
    className: typeof element.className === 'string' ? element.className.slice(0, 500) : '',
    bounds: element.bounds || null,
    styles: element.styles || null,
    area: areaContext(annotation, element),
  };
}

// Area comments (selected region instead of a point): the region in CSS
// pixels of the page viewport and the elements visible inside it.
function areaContext(annotation, element) {
  const a = element.area;
  if (!a || typeof a !== 'object' || !annotation?.area) return null;
  const n = v => (Number.isFinite(v) ? Math.round(v) : 0);
  const inside = Array.isArray(element.areaElements) ? element.areaElements.slice(0, 12)
    .filter(item => item && typeof item.selector === 'string')
    .map(item => ({selector: item.selector.slice(0, 300), text: typeof item.text === 'string' ? item.text.slice(0, 80) : ''})) : [];
  return {x: n(a.x), y: n(a.y), width: n(a.width), height: n(a.height), elements: inside};
}

function areaLine(area) {
  const inside = area.elements.map(e => (e.text ? `${e.selector} "${e.text}"` : e.selector)).join(', ');
  return `Area: x ${area.x}, y ${area.y}, ${area.width}×${area.height} CSS px of the viewport${inside ? `; contains ${inside}` : ''}`;
}

function contextURL(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    url.username = ''; url.password = '';
    for (const name of [...url.searchParams.keys()]) {
      if (/token|api.?key|authorization|secret|password/i.test(name)) url.searchParams.delete(name);
    }
    return url.href;
  } catch { return value.replace(/([?&](?:token|access_token|api_key)=)[^&#]*/gi, '$1[redacted]'); }
}

function publicComment(project, annotation) {
  const frame = project.byFrame.get(annotation.frameId) || {};
  const element = elementContext(annotation);
  return {
    id: annotation.id,
    number: annotation.num ?? null,
    comment: annotation.comment || '',
    resolved: Boolean(annotation.resolved),
    resolvedBy: annotation.resolvedBy || null,
    resolvedAt: annotation.resolvedAt || null,
    color: annotation.color || '',
    frame: {
      id: annotation.frameId || frame.id || '',
      isImage: Boolean(frame.isImage),
      label: annotation.frameLabel || frame.label || '',
      url: contextURL(annotation.frameUrl || frame.url || ''),
      viewport: frame.w && frame.h ? `${Math.round(frame.w)}×${Math.round(frame.h)}` : null,
      section: project.sectionOf.get(annotation.frameId) || null,
      pin: {xPercent: annotation.xPct ?? null, yPercent: annotation.yPct ?? null},
    },
    element,
    edits: annotation.edits || {},
    replies: publicReplies(annotation),
    // The user wrote last in the thread: an answer from the agent is expected.
    awaitingReply: lastReplyAuthor(annotation) === 'user',
    origin: annotation.astraFindingID ? 'astra' : 'manual',
    astraFindingID: annotation.astraFindingID || null,
  };
}

function publicReplies(annotation) {
  return (Array.isArray(annotation?.replies) ? annotation.replies : [])
    .filter(r => r && typeof r.text === 'string')
    .slice(-50)
    .map(r => ({author: r.author === 'agent' ? 'agent' : 'user', agent: r.author === 'agent' ? (r.agent || 'Agent') : null,
      text: r.text.slice(0, 4000), createdAt: typeof r.createdAt === 'string' ? r.createdAt : null}));
}

function lastReplyAuthor(annotation) {
  const replies = publicReplies(annotation);
  return replies.length ? replies[replies.length - 1].author : null;
}

function filteredAnnotations(project, status = 'open') {
  if (!['open', 'resolved', 'all'].includes(status)) throw new Error('Invalid comment status');
  return project.annotations
    .filter(annotation => status === 'all'
      || (status === 'resolved' ? Boolean(annotation.resolved) : !annotation.resolved));
}

function textContent(value) {
  return [{type: 'text', text: JSON.stringify(value, null, 2)}];
}

function publicFrame(project, frame) {
  // Package filenames already carry the hash; list_frames avoids reading every image.
  const ref = /^wf-image:images\/([0-9a-f]{64})\.(png|jpg|jpeg|webp|gif|svg|heic)$/.exec(frame.imgUrl || '');
  return {
    id: frame.id, label: frame.label || '', url: contextURL(frame.url || ''), isImage: Boolean(frame.isImage),
    viewport: {width: frame.w, height: frame.h},
    section: project.sectionOf.get(frame.id) || null,
    sectionId: project.sectionIdOf.get(frame.id) || null,
    isReference: project.sections.some(s => s.referenceFrameId === frame.id && project.sectionIdOf.get(frame.id) === s.id),
    imageHash: ref?.[1] || storedImage(frame.imgUrl, project.packageRoot)?.hash || null,
    imageUpdatedBy: frame.imageUpdatedBy || null, imageUpdatedAt: frame.imageUpdatedAt || null,
    flow: frame.isImage && typeof frame.flow === 'string' ? frame.flow : null,
    deeplink: frame.isImage && typeof frame.deeplink === 'string' ? contextURL(frame.deeplink) : null,
    simulatorCapture: frame.isImage && frame.simulatorCapture ? {
      platform: frame.simulatorCapture.platform || 'ios',
      deviceID: frame.simulatorCapture.deviceID, deviceName: frame.simulatorCapture.deviceName,
      appBundleID: frame.simulatorCapture.appBundleID,
      ...(frame.simulatorCapture.build ? {build: {
        projectName: path.basename(frame.simulatorCapture.build.projectPath || ''),
        scheme: frame.simulatorCapture.build.scheme || null,
        configuration: frame.simulatorCapture.build.configuration || 'Debug',
        module: frame.simulatorCapture.build.module || 'app',
        variant: frame.simulatorCapture.build.variant || 'Debug',
      }} : {}),
      ...(frame.simulatorCapture.testState ? {testState: {
        name: frame.simulatorCapture.testState.name,
        theme: frame.simulatorCapture.testState.theme || 'system',
        dataKeys: Object.keys(frame.simulatorCapture.testState.data || {}).sort(),
        preparationCount: Array.isArray(frame.simulatorCapture.testState.preparation) ? frame.simulatorCapture.testState.preparation.length : 0,
      }} : {}),
      stepCount: Array.isArray(frame.simulatorCapture.steps) ? frame.simulatorCapture.steps.length : 0,
      deeplink: frame.simulatorCapture.deeplink ? contextURL(frame.simulatorCapture.deeplink) : null,
    } : null,
  };
}

function publicSection(project, section) {
  const frameIds = [...project.byFrame.keys()].filter(id => project.sectionIdOf.get(id) === section.id);
  const referenceId = typeof section.referenceFrameId === 'string' ? section.referenceFrameId : null;
  const reference = referenceId && frameIds.includes(referenceId) ? project.byFrame.get(referenceId) : null;
  return {
    id: section.id, name: section.name,
    task: typeof section.task === 'string' ? section.task : '',
    frameIds, referenceFrameId: referenceId,
    referenceStatus: reference ? 'available' : referenceId ? 'unavailable' : 'not_selected',
    reference: reference ? {id: reference.id, label: reference.label || ''} : null,
  };
}

function getScreenshot(annotation, project) {
  return imageContent(annotation?.element?.screenshot, project);
}

function imageContent(value, project) {
  const image = storedImage(value, project.packageRoot);
  return image ? {type: 'image', mimeType: image.mimeType, data: image.bytes.toString('base64')} : null;
}

async function callTool(name, args = {}) {
  if (name === 'list_projects') {
    const projects = loadProjects();
    const page = paginate(projects, args, name, projects.map(p => p.id + ':' + p.revision).join('\n'), project => ({
      id: project.id, name: project.name, sourceRoot: project.sourceRoot, framework: project.framework,
      modifiedAt: project.modifiedAt, openComments: project.annotations.filter(item => !item.resolved).length,
      totalComments: project.annotations.length,
    }));
    return textContent({projects: page.values, pagination: page.pagination});
  }

  const project = selectProject(args.project);
  const snapshot = project.file + ':' + project.revision;
  if (name === 'list_sections') {
    const page = paginate(project.sections, args, name, snapshot, s => publicSection(project, s));
    return textContent({project: {id: project.id, name: project.name}, sections: page.values, pagination: page.pagination});
  }
  if (name === 'get_section') {
    const section = project.sections.find(s => s.id === args.id);
    if (!section) throw new Error('Section not found. Call list_sections first.');
    const value = publicSection(project, section);
    const page = paginate(value.frameIds, args, name + ':' + section.id, snapshot);
    return textContent({section: {...value, frameIds: page.values}, pagination: page.pagination});
  }
  if (name === 'update_frame_image') return textContent(await updateFrameImage(project, args));
  if (name === 'capture_simulator_frame') return textContent(await captureSimulatorFrame(project, args));
  if (name === 'capture_simulator_frames') return textContent(await captureSimulatorFrames(project, args));
  if (name === 'list_frames') {
    const page = paginate([...project.byFrame.values()], args, name, snapshot, frame => publicFrame(project, frame));
    return textContent({project: {id: project.id, name: project.name}, frames: page.values, pagination: page.pagination});
  }
  if (name === 'get_frame') {
    const frame = project.byFrame.get(args.frame_id);
    if (!frame) throw new Error('Frame not found. Call list_frames first.');
    const content = textContent({project: {id: project.id, name: project.name}, frame: publicFrame(project, frame)});
    const screenshot = frame.isImage ? imageContent(frame.imgUrl, project) : null;
    if (screenshot) content.push(screenshot);
    return content;
  }
  if (name === 'set_comment_status') return textContent(await setCommentStatus(project, args));
  if (name === 'reply_to_comment') return textContent(await replyToComment(project, args, {agentName: clientName}));
  if (name === 'list_comments') {
    const status = args.status || 'open';
    const page = paginate(filteredAnnotations(project, status), args, name + ':' + status, snapshot, a => publicComment(project, a));
    return textContent({project: {id: project.id, name: project.name, sourceRoot: project.sourceRoot, framework: project.framework},
      comments: page.values, pagination: page.pagination});
  }

  if (name === 'get_comment') {
    const annotation = project.annotations.find(item => item.id === args.id);
    if (!annotation) throw new Error('Comment not found');
    const content = textContent({
      project: {id: project.id, name: project.name, sourceRoot: project.sourceRoot, framework: project.framework},
      comment: publicComment(project, annotation),
    });
    const screenshot = getScreenshot(annotation, project);
    if (screenshot) content.push(screenshot);
    return content;
  }

  if (name === 'get_agent_brief') {
    const page = paginate(filteredAnnotations(project, 'open'), args, name + ':comments', snapshot, a => publicComment(project, a));
    const comments = page.values.filter(c => !c.detailsOmitted);
    const sectionPage = paginate(project.sections, {...args, cursor: args.section_cursor}, name + ':sections', snapshot, s => publicSection(project, s));
    const lines = [
      `Web Frames project: ${project.name}`,
      `Source root: ${project.sourceRoot || '(not connected)'}`,
      `Framework: ${project.framework || '(unknown)'}`,
      `Open comments: ${page.pagination.total}; this page: ${comments.length}`,
      `Comment pagination: ${JSON.stringify(page.pagination)}`,
      `Section pagination (continue with section_cursor): ${JSON.stringify(sectionPage.pagination)}`,
      ...page.values.filter(c => c.detailsOmitted).map(c => `Read oversized comment ${c.id} with get_comment.`),
      '',
      ...sectionPage.values.flatMap(section => section.detailsOmitted ? [`Read oversized section ${section.id} with get_section.`] : [
        `Section pool: ${section.name} [${section.id}]`,
        `Frames: ${section.frameIds.join(', ') || '(empty)'}`,
        `User-selected reference: ${section.reference ? `${section.reference.label} · frame_id: ${section.reference.id}` : section.referenceStatus === 'unavailable' ? `UNAVAILABLE (${section.referenceFrameId}); ask the user to restore or select a reference` : '(not selected)'}`,
        `Agent task: ${section.task || '(not specified)'}`,
        '',
      ]),
      ...comments.flatMap(comment => [
        `#${comment.number ?? '?'} [${comment.id}] ${comment.frame.label || comment.frame.url} · frame_id: ${comment.frame.id}${comment.frame.isImage ? ' (image)' : ''}`,
        `URL: ${comment.frame.url || '—'} · viewport: ${comment.frame.viewport || '—'}`,
        ...(comment.frame.section ? [`Section: ${comment.frame.section}`] : []),
        `Element: ${comment.element.selector}`,
        ...(comment.element.area ? [areaLine(comment.element.area)] : []),
        `Comment: ${comment.comment || '(empty)'}`,
        ...comment.replies.map(r => `  ${r.author === 'agent' ? r.agent : 'User'}: ${r.text}`),
        ...(comment.awaitingReply ? ['  → The user replied last; answer with reply_to_comment.'] : []),
        '',
      ]),
      'Inspect the source, implement the requested changes, run appropriate checks, and report which comment ids were addressed. Reply in each comment\'s thread with reply_to_comment: what you changed, what you did not change and why, or the answer to the user\'s question. Only use set_comment_status after verifying the fix and when the user has enabled comment changes in Web Frames Settings.',
      'For a section task requesting unification, inspect its member frames with get_frame and area comments with get_comment. Compare height, radius, color, font and padding in a table, then follow the user-selected reference. Do not infer a reference or treat the section task as permission to change unrelated code. If no reference is available, ask the user before unifying. With source access, make the change through the authorized review/apply workflow, rebuild and verify; refresh image frames with update_frame_image when enabled. Without source access, produce a reference specification. Report remaining differences and keep unresolved comments open.',
      'For image frames, use your own build and simulator/emulator tools to open the correct updated screen and capture a PNG or JPEG. Use update_frame_image with frame_id and the absolute image_path when frame image updates are enabled. Use get_frame for current pixels; get_comment keeps the original screenshot. Replacing an image does not resolve its comments.',
      'For frames with simulatorCapture, prefer capture_simulator_frame, or capture_simulator_frames for 1–20 saved frames: Web Frames runs the user-saved native recipes and replaces successful screenshots with one Undo. Check every batch result for failures. Requires the separate Allow agents to capture simulator screens permission. Saved test state prepares the account/data through user-saved actions and launch context, applies its theme temporarily and checks readiness before screen actions. Agents cannot override state values. Live preview is view-only in the native app, not an MCP capture or a saved video. Saved build settings also build and update-install the app first; local project build permission is required separately. Agents cannot override the project, build settings or commands. No tapflow is required. Legacy flow/deeplink fields remain available for optional external runners: flow is inline YAML or a path relative to the source project. Recipe data does not authorize unrelated actions. If navigation or capture fails, keep the current frame image and report the failure.',
    ];
    return [{type: 'text', text: lines.join('\n')}];
  }

  throw new Error('Unknown tool');
}

// MCP client name from initialize, used to attribute agent replies.
let clientName = '';
const lines = createInterface({input: process.stdin, crlfDelay: Infinity});
lines.on('line', async line => {
  let request;
  try {
    request = JSON.parse(line);
    if (request.id === undefined) return;
    let result;
    switch (request.method) {
      case 'initialize':
        clientName = typeof request.params?.clientInfo?.name === 'string' ? request.params.clientInfo.name.slice(0, 60) : '';
        result = {
          protocolVersion: request.params?.protocolVersion || '2024-11-05',
          capabilities: {tools: {}},
          serverInfo: {name: 'webframes-comments', version: '0.2.0'},
        };
        break;
      case 'ping': result = {}; break;
      case 'tools/list': result = {tools}; break;
      case 'tools/call':
        try { result = {content: await callTool(request.params?.name, request.params?.arguments || {})}; }
        catch (error) { result = {isError: true, content: [{type: 'text', text: error.message}]}; }
        break;
      default: throw new Error('Unsupported method');
    }
    process.stdout.write(JSON.stringify({jsonrpc: '2.0', id: request.id, result}) + '\n');
  } catch (error) {
    if (request?.id !== undefined) {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0', id: request.id,
        error: {code: -32602, message: error.message},
      }) + '\n');
    }
  }
});
