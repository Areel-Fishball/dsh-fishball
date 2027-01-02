/**
 * Which test area owns each test file, and which areas each source file selects (TESTING.md, "Test areas").
 * Data only; test-areas.mjs reads and checks it.
 *
 * Lists are space-separated. `x*` is a prefix (subfolders included), `x/` a folder, anything else one exact name.
 * The first row that matches owns the file, so put the narrower row first.
 *
 * - `tests`: names under tests/, without `.test.mjs`. To add an area, add a row here and name it in `sources`.
 * - `sources`: every other file, relative to the package. `/x` is another package's file, from the repository
 *   root, that this package's tests read. Without such a row, a package this one uses selects every area.
 *   A folder does not cover the README.md, USE-CASES.md or LICENSE in it; name one that a test reads.
 * - `fast`: test files that start no DSH and finish in about a second. Time one before adding it.
 */
export const ALL = 'all'

export const TEST_AREAS = Object.freeze({
  'fishball-taskboard': {
    tests: {
      watch: 'a0* acceptance-watching old-watch-cards script-watch-* simple-watch-* v4-watch-hook',
      procedure: 'accept-owner-steps after-acceptance b07-* kept-sessions parallel-steps procedure-* step-*',
      review: 'accept-finish accept-result acceptance-review-actions approved-review review-* send-back',
      project: 'archive-told archived-* l00-project-delete-prune project-* projects ps1* tb2*',
      suggestions: 'suggestions-*',
      view: 'acceptance-board-* after-acceptance-page board-roots dialog-* focus-return-hosted host-binding ime-keys main-theme sidebar-* tab-* taskboard-* tbui-* u12-report-view u13-report-open-view view',
      wake: 'accept-still b05-* v4-wakes wake* w0*',
      session: 'approve-archive-retry l03-* l06-* l07 l08-* l09-* l10-* l11/* l13-* main-session-change s0* t06-* task-session* u1* work-*',
      owner: 'accept-climb accept-pause accept-refused accept-unsettled acceptance-block-* c0* dropped-dependency own-* owner-* p01-* pass-on-words required-start-wording',
      board: 'b04-* b06-* board board-index board-writes board-v2-migration caps close* fresh-install inert l00-closing-admission l02-* l04-* merge-requests no-rewrite q04-* required-task-* role-* rules status-* task-note-* task-worktrees* v4-* waiting',
    },
    sources: [
      { files: 'src/watch/ src/watches.js src/prompt-watch.js src/check-runner.js', areas: 'watch board wake project owner session view review' },
      { files: 'src/procedures.js src/procedure-service.js src/updater.js src/updater-constants.js', areas: 'procedure board review session owner wake project view' },
      { files: 'src/reviews.js', areas: 'review owner board session procedure project wake view' },
      { files: 'src/project-icon.js src/saved-icons.js', areas: 'project view board' },
      { files: 'src/suggestions.js src/constants/suggestions.js', areas: 'suggestions board project view wake' },
      // One row: the page loads every chunk together, and each chunk edit restamps client.js (client-stamps.mjs).
      // These are the areas with a test that renders it.
      { files: 'client*', areas: 'view review project session watch suggestions' },
      // The shared lifecycle. Files are named one by one so that a new one has to choose its areas.
      { files: 'src/project-edit.js src/project-entries.js src/project-exchange.js src/project-handoff.js src/project-prompt.js src/project-reclaim.js src/project-service.js src/project-start.js src/project-suspend.js src/project-tools.js src/projects.js src/sub-projects.js', areas: ALL },
      { files: 'src/acceptance.js src/after-acceptance.js src/owner.js src/owner-words.js src/blocks.js src/close.js src/whole-close.js src/merge-requests.js src/exchanges.js src/failures.js src/handoff.js src/manager-rules.js src/sessions.js src/task-entries.js src/task-lead.js src/scheduler.js src/stall.js src/step-driver.js src/step-judge.js src/steps.js src/wake.js src/worktrees.js', areas: ALL },
      { files: 'src/board.js src/board-context.js src/config.js src/constants.js src/constants/ src/input.js src/language.js src/limits.js src/migration.js src/model.js src/panels.js', areas: ALL },
      { files: 'src/prompt.js src/prune.js src/routes.js src/rules.js src/service.js src/store.js src/tasks.js src/tools.js src/view.js', areas: ALL },
      { files: 'index.js package.json cordis.patch.yml assets/', areas: ALL },
      { files: 'tests/', areas: ALL },
      { files: '/dsh-fishball/packages/core/src/wake-queue/ /dsh-fishball/packages/core/src/task-admission.js', areas: 'project watch' },
      { files: '/dsh-fishball/packages/core/cordis.patch.yml /dsh-fishball/docs/plugins/fishball-taskboard.md', areas: 'watch' },
    ],
    fast: 'rules review-regressions*',
  },
  'fishball-core': {
    tests: {
      cards: 'approval-* asks* c0* dsh-escalation-reason native-ask-* question-* status-lights-system u13* project/card* project/ps1-asks-*',
      project: 'project/*',
      tasks: 'a03* b05* early-message l0* l13* main-task-* restart-* s0* t06* targets-runtime-* targets-host-tools task* work-tools',
      wake: 'events* journal-* legacy-* notify-* p01-pending-* pending-* plugin-task-wake* q0* request-in-running-turn* retire-* w0* wake-*',
      manager: 'direct-reply f06a* manager* message-quote model-check-limit model-test native-calls own-* owner-* p01-role-* persona presets* role-* scoped-* session-* skills-reader standard-* watch-check-session',
      link: 'bridge* exposure external-agents identity link* wire work-session*',
      settings: 'icons native-fishball-* project-icon project-icon-look settings* start-* status',
      plugins: 'plugin-install*',
      surface: 'child-* contracts host-profile members package ui-*',
    },
    sources: [
      { files: 'src/exposure/probe.js', areas: 'link' },
      { files: 'host/ locale/', areas: 'surface' },
      { files: 'src/work-session/ tests/work-session/', areas: 'link' },
      { files: 'src/own-agents/', areas: 'manager' },
      { files: 'src/exposure/ src/main-icon/ client*', areas: 'link settings surface' },
      { files: 'src/skills/ src/presets/ src/session-text/ src/manager/standard-skills.js src/persona.js', areas: 'manager tasks project cards surface wake link' },
      { files: 'src/plugins/ src/plugin-tool-registry.js', areas: 'plugins manager surface' },
      { files: 'src/asks/ src/events/ src/wake-queue/ src/manager/project-* src/manager/task-* src/project-tool-registry.js src/check-tool-registry.js src/task-* src/board-tools.js', areas: 'cards project tasks wake manager link surface' },
      { files: 'src/bridge/ src/identity/ src/link/ src/targets/ src/settings/ src/status/ src/main/ src/http/ src/guards/ src/page/ src/session/ src/model/ src/schedule/ src/manager/', areas: ALL },
      { files: 'src/refusal.js src/tool-* contracts/ package.json cordis.patch.yml assets/ screenshots.json THIRD_PARTY_NOTICES.md', areas: ALL },
      { files: 'contracts/README.md', areas: 'surface' },
      { files: 'tests/asks/', areas: 'cards tasks manager project wake link' },
      { files: 'tests/', areas: ALL },
      // tests/project/ps1-world.mjs loads the real ask-card model.
      { files: '/dsh-fishball/packages/core/ui/client.asks-model.js /dsh-fishball/packages/core/ui/client.asks-resources.js', areas: 'cards project' },
      // The members test scans every shipped task board file; the rest of the task board selects every area.
      { files: '/amenities/taskboard/client*', areas: 'surface' },
    ],
    fast: 'skills-reader',
  },
})
