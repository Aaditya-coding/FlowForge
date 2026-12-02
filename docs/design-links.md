# FlowForge Design Links & UI Review

## Figma Blueprints

| Milestone | Scope | Figma Link | Status |
| --- | --- | --- | --- |
| **B1** | Authentication (Login, Register, Forgot Password) | _Add B1 Figma URL here_ | Implemented |
| **B2** | Visual Workflow Builder & Workflows Library | _Add B2 Figma URL here_ | Implemented |

---

## B2 Review Notes (`Frontend/`)

- **Canvas (`WorkflowBuilder.tsx`)**: React Flow (`@xyflow/react`) canvas with drag-and-drop / click-to-add palette (Triggers, Actions, Logic, AI), Condition `True` / `False` handles, edge/node deletion (`Delete` / `Backspace`), Undo/Redo, Zoom/Fit, Validation panel, and `Ctrl+S` save.
- **Inspector & Workflow Settings**: `WorkflowSettings` persists `name`, `description`, `schedule`, and `errorHandling` alongside `NodeSettings`, `RetrySettings`, and `OutputSample`.
- **Simulated Run Honesty**: Local canvas execution is explicitly labeled as a simulated **Local preview** (`Run preview` / `Run log (Local preview)`); real execution runs in B6.
- **Workflows Library & Templates (`pages.tsx`, `TemplatesPage.tsx`)**: Duplicating a workflow or creating from a template marks the request as new (`isNew = true`) so backend `POST /workflows` is used cleanly.
- **Breadcrumbs (`AppLayout.tsx`)**: Both `wf_*` client IDs and backend UUIDs under `/app/workflows/:id` render as **Builder**.
