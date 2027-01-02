/**
 * Procedures (docs/design/taskboard-procedure): the step marks a card shares, a task's read-only flow, the
 * library and the flowchart editor. A part of client.js.
 */
window.__ModuleLoader__.load({
  id: 'fishball-taskboard',
  chunk: 'client.procedure.js',
  factory() {
    function part({
      React, h, ui, BOARD, FB, S, HOOK, list, vocabText, statusText, plural, classes, joinText, button, iconButton, chevron, disclosure, Chip, Collapse, Empty,
      SessionList, Glyph, glyphIcon, DeleteDialog, FolderSection, FolderRow, Screen, codePoints,
    }) {
      const { Checkbox, IconCloseOutlineRegular, IconPlusOutlineRegular, IconTrashOutlineRegular } = ui
      /** A step's status: the task status names (a step is an internal task), or its own pending and skipped. */
      const StepBadge = ({ t, state, step }) => (step?.merge && state === BOARD.blocked ? h('span', { className: S.badge, [HOOK.stepState]: state }, t('mergeFailed')) : h('span', { className: S.badge, [HOOK.stepState]: state },
        state === BOARD.done ? h(Glyph, { glyph: BOARD.tickGlyph, size: BOARD.glyphPx.step }) : null, vocabText(t, BOARD.vocab.step, state, statusText(t, state))))
      /** A step's name; the ready-made merge step has the page's own word. */
      const stepNameOf = (t, step) => (step.merge ? t('merge') : step.name)
      /** A step that ends in the owner's review: the loop mark of the approved mock. */
      const LoopMark = ({ t }) => h('span', { className: S.loop, role: 'img', title: t('ownerReview'), 'aria-label': t('ownerReview') }, h(Glyph, { glyph: BOARD.loopGlyph, size: BOARD.glyphPx.loop }))
      /** A procedure's head line: `before`, the flow glyph and its name, `after` (a card's way to its flow). */
      const ProcHead = ({ procedure, before, after }) => h('div', { className: S.procHead },
        before, h(Glyph, { glyph: BOARD.flowGlyph, size: BOARD.smallIcon }), h('span', { className: S.grow }, procedure.name), after)

      const sessionsOfStep = (task, step) => list(task.sessions).filter((session) => list(step.sessions).includes(session.bindingId))
      const isStepReview = (step) => step.status === BOARD.awaitingReview && step.review_record
      /** Where a running procedure stands, "Stage n/N" (the owner, 2026-12-06); a step with no session says "Needs a session" itself. */
      const stageNumbers = (procedure) => ({ stage: procedure.stage + 1, stages: procedure.stages.length })
      const stageLabel = (t, task) => (task.procedure.complete ? null : t('stageOf', stageNumbers(task.procedure)))
      const FlowIcon = glyphIcon(BOARD.flowGlyph)
      const UpIcon = glyphIcon(BOARD.upGlyph)
      const DownIcon = glyphIcon(BOARD.downGlyph)
      /** Where a task's procedure stands now: its current stage's steps (none once complete or without one). */
      const currentStepsOf = (task) => (task.procedure && !task.procedure.complete ? task.procedure.stages[task.procedure.stage].steps : [])
      const stepReviewsOf = (task) => currentStepsOf(task).filter(isStepReview)
      /** A procedure's one-line outline: its steps' names, parallel ones joined, stages in order (data, not copy). */
      const outlineOf = (t, stages) => stages.map((stage) => stage.steps.map((step) => stepNameOf(t, step)).join(BOARD.procedure.outline.parallel)).join(BOARD.procedure.outline.next)
      /** A library record's stages, those after the acceptance (`after`) behind the others. */
      const allStages = (item) => [...item.stages, ...list(item.after)]
      const plusLabel = (label) => [h(IconPlusOutlineRegular, { key: 'icon', size: BOARD.smallIcon }), label]

      /** The flowchart (approved mock): stages top to bottom, parallel steps side by side, the final review after the first `reviewAt` of them (`accepted`: it is over); `stepOf` draws a step, `edit` adds the editor's tools. */
      function Flow({ t, stages, reviewAt = stages.length, accepted, current, stepOf, edit }) {
        const arrow = (key) => h('li', { key, className: S.connector, 'aria-hidden': true }, h(Glyph, { glyph: BOARD.downGlyph, size: BOARD.smallIcon }))
        const between = (index) => (edit ? edit.connector(index, index > reviewAt) : index > 0 || reviewAt === 0 ? arrow('arrow-' + index) : null)
        const review = [
          edit ? edit.connector(reviewAt, false) : stages.length > 0 && reviewAt > 0 ? arrow('arrow-end') : null,
          h('li', { key: 'end', className: S.endNode, [HOOK.review]: true }, accepted ? t('accepted') : h(Chip, { t, status: BOARD.awaitingReview })),
        ]
        return h('ol', { className: classes(S.flow, !edit && S.flowView), [HOOK.flow]: true },
          stages.flatMap((stage, index) => [
            ...(index === reviewAt ? [...review, edit ? edit.connector(index, true) : arrow('arrow-after')] : [between(index)]),
            h('li', {
              key: 'stage-' + (stage.key ?? index), className: classes(S.stage, S.enter), [HOOK.stage]: index,
              [HOOK.current]: index === current || undefined, [HOOK.parallel]: stage.steps.length > 1 || undefined,
            },
            stage.steps.length > 1 ? h('span', { className: S.parallel }, t('parallel')) : null,
            h('div', { className: S.stageSteps }, stage.steps.map((step, at) => stepOf(step, index, at))),
            edit ? edit.tools(index) : null),
          ]),
          ...(reviewAt < stages.length ? [] : review),
          edit ? edit.connector(stages.length, true) : null)
      }

      /** One step of the flow; a step with auto-judge instructions has the scale mark, which shows the owner's text in place (procedure-loops mock). */
      function FlowStep({ t, task, step, open }) {
        const [shown, setShown] = React.useState(false)
        return h('div', { className: S.stepNode, [HOOK.step]: step.id, [HOOK.stepState]: step.status },
          h('div', { className: S.stepTop }, h('strong', null, stepNameOf(t, step)), step.review ? h(LoopMark, { t }) : null,
            step.autoJudge ? disclosure({ open: shown, label: t('autoJudge'), title: t('autoJudge'), className: S.judgeMark, onClick: () => setShown(!shown), [HOOK.judge]: step.id },
              h(Glyph, { glyph: BOARD.judgeGlyph, size: BOARD.glyphPx.judge })) : null),
          h(StepBadge, { t, state: step.status, step }),
          step.autoJudge && shown ? h('p', { className: S.judgeText, [HOOK.judgeText]: true }, step.autoJudge) : null,
          step.merge ? null : h(SessionList, { t, sessions: sessionsOfStep(task, step), title: step.name, open }))
      }
      /** A task's own procedure, read-only: done steps ticked, the current stage outlined, pending muted, skipped struck through. */
      function TaskFlow({ t, task, open, frame }) {
        const { procedure } = task
        const stepOf = (step) => h(FlowStep, { key: step.id, t, task, step, open })
        return h(Screen, { ...frame, title: task.title, extra: { [HOOK.procedure]: task.id } },
          h(ProcHead, { procedure, before: h(Chip, { t, status: task.status }) }),
          h(Flow, { t, stages: procedure.stages, reviewAt: procedure.reviewAt, accepted: procedure.accepted, current: procedure.complete ? undefined : procedure.stage, stepOf }))
      }

      /** A location's procedures: its own, then each ancestor's and the global ones (the owner, Q2: inherited), by scope; New adds to the location's scope. */
      function ProcedureLibrary({ t, board, forest, scope, title, open, frame }) {
        const pathOf = (id) => forest.path(id).map((project) => project.name).join(BOARD.routeSeparator)
        const groups = [...(scope === BOARD.home ? [] : forest.path(scope).reverse().map((project) => ({ id: project.id, label: pathOf(project.id) }))), { id: null, label: t('global') }]
        const library = list(board.procedures)
        return h(Screen, { ...frame, title },
          groups.map((group, index) => {
            const items = library.filter((item) => item.project_id === group.id)
            if (index > 0 && items.length === 0) return null
            const tools = index === 0 ? button(plusLabel(t('newProcedure')), () => open({ project_id: group.id }), { variant: BOARD.variant.outline, [HOOK.action]: BOARD.action.newProcedure }) : null
            return h(FolderSection, { key: String(group.id), title: group.label, tools },
              items.length === 0 ? h(Empty, { t }) : h('ul', { className: S.list }, items.map((item) => h(FolderRow, {
                key: item.id, glyph: BOARD.flowGlyph, name: item.name, line: joinText(plural(t, 'stages', allStages(item).length), outlineOf(t, allStages(item))),
                attrs: { [HOOK.procedure]: item.id, onClick: () => open(item) },
              }))))
          }))
      }

      // The editor's draft: stages and steps carry a local key, so a moved or removed one keeps its inputs.
      let draftKey = 0
      const keyed = (item) => ({ ...item, key: ++draftKey })
      const blankStep = () => keyed({ name: '', instruction: '', review: false, autoJudge: '', shown: {} })
      const blankStage = () => keyed({ steps: [blankStep()] })
      const mergeStage = () => keyed({ steps: [keyed({ merge: true })] })
      const isMerge = (stage) => stage.steps[0].merge === true
      /** An editable copy of a library record, or a new one in `project_id`'s scope (null: global): all stages in one list, the first `reviewAt` of them before the final review. */
      const draftOf = (item) => ({
        id: item.id, project_id: item.project_id ?? null, version: item.version, name: item.name ?? '',
        // `shown`: a text field starts open when it has text; editing it never folds it.
        reviewAt: item.stages ? item.stages.length : 1,
        stages: item.stages ? allStages(item).map((stage) => keyed({ steps: stage.steps.map(({ autoJudge = '', ...step }) => keyed(step.merge ? { merge: true } : {
          ...step, autoJudge, shown: { instruction: step.instruction !== '', autoJudge: autoJudge !== '' },
        })) })) : [blankStage()],
      })
      const stagesOut = (stages) => stages.map((stage) => ({ steps: stage.steps.map(({ name, instruction, review, autoJudge, merge }) => (merge ? { merge } : { name, instruction, review, autoJudge })) }))
      /** The host's refusal field of one step's input (procedures.js normalizeStages). */
      const stepField = (draft, stage, index, key) => (stage < draft.reviewAt ? 'stages[' + stage : 'after[' + (stage - draft.reviewAt)) + '].steps[' + index + '].' + key

      /** A text of a step behind its `label`, open at first where it has one (`first`); the board's own disclosure and motion. */
      function Fold({ first, label, children }) {
        const [open, setOpen] = React.useState(Boolean(first))
        return h('div', { className: S.group }, disclosure({ open, className: S.groupToggle, onClick: () => setOpen(!open) }, chevron(), label), h(Collapse, { open }, children))
      }

      /** The flowchart editor: the name, then each stage's parallel steps (name, owner review, instruction) and tools. The host's refusal marks its field. */
      function ProcedureEditor({ t, draft, setDraft, busy, invalidField, save, remove, frame }) {
        const limits = BOARD.procedure
        const change = (fn) => setDraft((current) => { const next = structuredClone(current); fn(next); return next })
        const input = (field, value, label, onChange, className) => ({
          className: classes(FB.field, className), 'aria-invalid': invalidField === field || undefined, [HOOK.field]: field,
          value, 'aria-label': label, placeholder: label, disabled: busy, onChange: (event) => onChange(event.target.value),
        })
        const setStep = (stage, index, key, value) => change((next) => { next.stages[stage].steps[index][key] = value })
        // Instruction and Auto-judge instructions; `max` adds the scale mark and the "n / max" count.
        const textField = (step, stage, index, key, max) => h(Fold, { first: step.shown[key], label: [max ? h('span', { key: 'mark', className: S.judge }, h(Glyph, { glyph: BOARD.judgeGlyph, size: BOARD.glyphPx.judgeSummary })) : null, t(key)] },
          h('textarea', input(stepField(draft, stage, index, key), step[key], t(key), (value) => setStep(stage, index, key, value), S.area)),
          max ? h('span', { className: S.charCount, [HOOK.charCount]: true, 'aria-hidden': true }, codePoints(step[key]) + limits.countSeparator + max) : null)
        const stepOf = (step, stage, index) => (step.merge ? h('div', { key: step.key, className: classes(S.stepNode, S.enter), [HOOK.merge]: true },
          h('div', { className: S.stepTop }, h('strong', null, t('merge'))), h('span', null, t('mergeInto'))) : h('div', { key: step.key, className: classes(S.stepNode, S.enter) },
          h('div', { className: S.stepTop },
            h('input', { type: BOARD.native.text, ...input(stepField(draft, stage, index, 'name'), step.name, t('stepName'), (value) => setStep(stage, index, 'name', value)) }),
            draft.stages[stage].steps.length > 1
              ? iconButton(t('removeStep'), IconCloseOutlineRegular, () => change((next) => next.stages[stage].steps.splice(index, 1)), { disabled: busy, [HOOK.action]: BOARD.action.removeStep })
              : null),
          h('div', { className: S.procHead },
            h(Checkbox, { checked: step.review, disabled: busy, label: t('ownerReview'), onChange: (checked) => setStep(stage, index, 'review', checked) }),
            h('span', { className: S.loop }, h(Glyph, { glyph: BOARD.loopGlyph, size: BOARD.glyphPx.loop }))),
          textField(step, stage, index, 'instruction'),
          textField(step, stage, index, 'autoJudge', limits.autoJudgeChars)))
        // Next to the final review a stage moves past it, and stays where it is among the stages. A merge has no place before it.
        const moveStage = (from, step) => change((next) => {
          if (from === next.reviewAt - 1 && step > 0) next.reviewAt -= 1
          else if (from === next.reviewAt && step < 0) next.reviewAt += 1
          else next.stages.splice(from + step, 0, ...next.stages.splice(from, 1))
        })
        const canMove = (stage, step) => (stage === draft.reviewAt && step < 0 ? !isMerge(draft.stages[stage])
          : stage === draft.reviewAt - 1 && step > 0 ? true : stage + step >= 0 && stage + step < draft.stages.length)
        const tools = (stage) => h('div', { className: S.stageTools },
          isMerge(draft.stages[stage]) ? null : button(plusLabel(t('addStep')), () => change((next) => next.stages[stage].steps.push(blankStep())), {
            variant: BOARD.variant.outline, disabled: busy || draft.stages[stage].steps.length >= limits.steps, [HOOK.action]: BOARD.action.addStep,
          }),
          iconButton(t('moveUp'), UpIcon, () => moveStage(stage, -1), { disabled: busy || !canMove(stage, -1), [HOOK.action]: BOARD.action.moveUp }),
          iconButton(t('moveDown'), DownIcon, () => moveStage(stage, 1), { disabled: busy || !canMove(stage, 1), [HOOK.action]: BOARD.action.moveDown }),
          iconButton(t('removeStage'), IconTrashOutlineRegular, () => change((next) => { next.stages.splice(stage, 1); if (stage < next.reviewAt) next.reviewAt -= 1 }), { disabled: busy || draft.stages.length === 1, [HOOK.action]: BOARD.action.removeStage }))
        const isFull = draft.stages.length >= limits.stages
        const insert = (at, after, stage) => change((next) => { next.stages.splice(at, 0, stage()); if (!after) next.reviewAt += 1 })
        const connector = (at, after) => h('li', { key: 'add-' + at + (after ? '-after' : ''), className: S.connector },
          iconButton(t('addStage'), IconPlusOutlineRegular, () => insert(at, after, blankStage), {
            disabled: busy || isFull, [HOOK.action]: BOARD.action.addStage,
          }),
          after && at === draft.stages.length && !draft.stages.some(isMerge) ? button(plusLabel(t('addMerge')), () => insert(at, after, mergeStage), {
            variant: BOARD.variant.outline, disabled: busy || isFull, [HOOK.action]: BOARD.action.addMerge,
          }) : null)
        return h(Screen, { ...frame, title: t(draft.id ? 'editProcedure' : 'newProcedure'), extra: { [HOOK.editor]: draft.id ?? '' } },
          h('div', { className: S.grid },
            h('label', { className: S.field }, h('span', null, t('procedureName')),
              h('input', { type: BOARD.native.text, ...input('name', draft.name, t('procedureName'), (value) => change((next) => { next.name = value })) }))),
          h(Flow, { t, stages: draft.stages, reviewAt: draft.reviewAt, stepOf, edit: { tools, connector } }),
          h('div', { className: FB.acts },
            draft.id ? button(t('deleteProcedure'), remove, { variant: BOARD.variant.outline, disabled: busy, [HOOK.action]: BOARD.action.deleteProcedure }) : null,
            h('span', { className: S.grow }),
            button(t('cancel'), frame.back.onClick, { variant: BOARD.variant.outline, disabled: busy, [HOOK.action]: BOARD.action.cancel }),
            button(t('save'), save, { variant: BOARD.variant.primary, disabled: busy, [HOOK.action]: BOARD.action.saveProcedure })))
      }

      /** The editor's screen and its Delete confirmation; `done()` returns to the library once a write finished, unless the owner has left the editor by then. A refused field stays marked until the next edit. */
      function ProcedureEditorScreen({ t, board, draft, setDraft, write, frame, visible, done }) {
        const [invalidField, setInvalidField] = React.useState(undefined)
        const [removing, setRemoving] = React.useState(false)
        // As the Archive dialog (ProjectHeader): never behind a board out of sight.
        React.useEffect(() => { if (!visible) setRemoving(false) }, [visible])
        const alive = React.useRef(true)
        React.useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
        const finish = () => { if (alive.current) done() }
        // The dialog names the saved procedure, not the draft's edited name.
        const saved = list(board.procedures).find((item) => item.id === draft.id)
        const savedName = saved?.name ?? draft.name
        // Once told that the procedure changed elsewhere, the next Save replaces that change (its line says so).
        const [replacing, setReplacing] = React.useState(false)
        const save = async () => {
          const fields = { name: draft.name, stages: stagesOut(draft.stages.slice(0, draft.reviewAt)), after: stagesOut(draft.stages.slice(draft.reviewAt)) }
          const payload = draft.id
            ? { action: BOARD.procedure.action.update, id: draft.id, expectedVersion: replacing && saved ? saved.version : draft.version, ...fields }
            : { action: BOARD.procedure.action.create, ...(draft.project_id === null ? {} : { project_id: draft.project_id }), ...fields }
          const result = await write.send(BOARD.route.procedure, payload, BOARD.owner.saveProcedure, { title: draft.name.trim() })
          if (result.done) finish()
          else { setInvalidField(result.field); if (result.stale) setReplacing(true) }
        }
        const remove = async () => {
          const result = await write.send(BOARD.route.procedure, { action: BOARD.procedure.action.delete, id: draft.id }, BOARD.owner.deleteProcedure, { title: savedName })
          setRemoving(false)
          if (result.done) finish()
        }
        return h(React.Fragment, null,
          // An edit clears the host's last refusal mark: it named the draft as it was saved.
          h(ProcedureEditor, { t, draft, setDraft: (next) => { setInvalidField(undefined); setDraft(next) }, busy: write.busy, invalidField, save, remove: () => setRemoving(true), frame }),
          removing ? h(DeleteDialog, {
            t, title: t('deleteNamed', { name: savedName }), facts: [['tasksUsing', saved?.tasks_using ?? 0]], busy: write.busy,
            confirm: { label: 'deleteProcedure', action: BOARD.action.confirmDeleteProcedure }, onConfirm: remove, onCancel: () => setRemoving(false),
            hook: { [HOOK.deleteDialog]: draft.id },
          }) : null)
      }
      return { StepBadge, stepNameOf, LoopMark, ProcHead, sessionsOfStep, isStepReview, stageNumbers, stageLabel, FlowIcon, currentStepsOf, stepReviewsOf, TaskFlow, ProcedureLibrary, draftOf, ProcedureEditorScreen }
    }
    return { part }
  },
})
