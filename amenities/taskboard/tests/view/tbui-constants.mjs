// TBUI Project UI requirements data (docs/design/project-session §2.1, §6, §7, §9; the lead's TBUI requirements).
// Test data and contract labels/routes only; no client implementation is read.
export const TBUI = Object.freeze({
  defaultId: 'p_default',
  defaultName: 'Default Project',
  icons: Object.freeze(['folder', 'flag', 'rocket', 'book', 'wrench', 'flask']),
  defaultIcon: 'folder',
  state: Object.freeze({
    starting: 'Starting', active: 'Active', startFailed: 'Start Failed', running: 'Running', idle: 'Idle',
    archived: 'Archived', unavailable: 'Unavailable',
  }),
  stateWords: Object.freeze(['Starting', 'Active', 'Start Failed', 'Running', 'Idle', 'Archived', 'Unavailable']),
  label: Object.freeze({
    openSession: 'Open Project Session', removedChangeIcon: 'Change icon', archive: 'Archive Project',
    unarchive: 'Unarchive Project', retryStart: 'Retry Start', startWithBrief: 'Start with Brief',
    retry: 'Retry', cancel: 'Cancel',
  }),
  brief: Object.freeze({ goal: 'goal', criteria: 'criteria', background: 'background' }),
  route: Object.freeze({
    session: '/api/fishball-taskboard/project-session', icon: '/api/fishball-taskboard/project-icon',
    rename: '/api/fishball-taskboard/project/rename', archive: '/api/fishball-taskboard/project/archive',
    unarchive: '/api/fishball-taskboard/project/unarchive', start: '/api/fishball-taskboard/project/start',
    delete: '/api/fishball-taskboard/project/delete',
  }),
  code: Object.freeze({
    deleting: 'project-deleting', nameTaken: 'project-name-taken', invalidInput: 'invalid-input',
    sessionUnavailable: 'project-session-unavailable', archived: 'project-archived', notFound: 'project-not-found',
  }),
  http: Object.freeze({ ok: 200, badRequest: 400, conflict: 409, unavailable: 503 }),
  pageService: 'fishballPageView',
  /** A Project's icon on its page (docs/project-icon.md; DESIGN 42.10 "Menu and edit", 2026-12-31): the way to the sidebar's edit form. */
  hook: Object.freeze({
    avatar: 'data-fishball-project-avatar', glyph: 'data-fishball-project-glyph', color: 'data-fishball-icon-color', drawn: 'data-fishball-drawn-icon',
    /** The six-icon picker that stood under the icon until 2026-12-31. */
    retiredPicker: Object.freeze(['data-fishball-project-picker', 'data-fishball-icon-option', 'data-fishball-icon-current']),
  }),
  action: Object.freeze({ editProject: 'edit-project', retired: Object.freeze(['change-icon', 'select-icon']) }),
  editName: Object.freeze({ en: /^Edit Project \(icon: (.+)\)$/, zh: /^编辑项目（图标：(.+)）$/ }),
  /** The conversation-header entry, without a drawing, the task board registers (mounted per session with {sessionId}). */
  header: Object.freeze({ slot: 'conversation.session.header.actions', id: 'fishball-taskboard' }),
  key: Object.freeze({ enter: 'Enter', escape: 'Escape' }),
})
