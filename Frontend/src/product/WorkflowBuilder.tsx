import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  addEdge,
  Background,
  BackgroundVariant,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  reconnectEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useViewport,
  type Connection,
  type Edge as FlowEdge,
  type EdgeChangeset,
  type FinalConnectionState,
  type HandleType,
  type Node as FlowNode,
  type NodeChangeset,
  type NodeProps,
  type OnNodeDrag,
  type OnReconnect,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Braces,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Copy,
  Database,
  Filter,
  GitBranch,
  Globe2,
  Grid2X2,
  History,
  Mail,
  Maximize2,
  Merge,
  MessageSquare,
  MousePointerClick,
  PanelBottomClose,
  PanelBottomOpen,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Sheet,
  Sparkles,
  Trash2,
  Undo2,
  Webhook,
  Workflow as WorkflowIcon,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from "react-router";
import { getWorkflow, runWorkflow, saveWorkflow } from "../api/workflows";
import type {
  Edge as ApiEdge,
  ExecutionStatus,
  Node as ApiNode,
  NodeType,
  Workflow,
} from "../api/types";
import {
  CANVAS_GRID_SIZE,
  didEdgeConnectionChange,
  formatEdgeConditionLabel,
  isValidGraphConnection,
  resolveApiEdgeSourceHandle,
  snapPositionToGrid,
} from "./workflowCanvasUtils";

type PaletteType =
  | "manual"
  | "webhook"
  | "schedule"
  | "api"
  | "email"
  | "slack"
  | "database"
  | "delay"
  | "condition"
  | "filter"
  | "merge"
  | "agent"
  | "summarize"
  | "classify";

type BuilderNodeData = {
  label: string;
  paletteType: PaletteType;
  nodeType: NodeType;
  config: Record<string, unknown>;
  runStatus?: ExecutionStatus;
  issue?: string;
  generated?: boolean;
} & Record<string, unknown>;

type CanvasNode = FlowNode<BuilderNodeData, "workflowNode">;
type CanvasEdge = FlowEdge<Record<string, unknown>>;

type RunEntry = {
  id: string;
  label: string;
  status: ExecutionStatus;
  duration: number;
  retry: string;
  input: unknown;
  output: unknown;
  failed?: boolean;
};

type ValidationIssue = { nodeId?: string; message: string };

const paletteGroups: {
  title: string;
  phase?: string;
  items: { type: PaletteType; label: string; icon: typeof Play; nodeType: NodeType }[];
}[] = [
  {
    title: "Triggers",
    items: [
      { type: "manual", label: "Manual", icon: MousePointerClick, nodeType: "trigger" },
      { type: "webhook", label: "Webhook", icon: Webhook, nodeType: "trigger" },
      { type: "schedule", label: "Schedule", icon: Clock3, nodeType: "trigger" },
    ],
  },
  {
    title: "Actions",
    items: [
      { type: "api", label: "HTTP / API request", icon: Globe2, nodeType: "api" },
      { type: "email", label: "Send email", icon: Mail, nodeType: "action" },
      { type: "slack", label: "Slack message", icon: MessageSquare, nodeType: "action" },
      { type: "database", label: "Write to sheet / database", icon: Database, nodeType: "action" },
      { type: "delay", label: "Delay", icon: Clock3, nodeType: "action" },
    ],
  },
  {
    title: "Logic",
    items: [
      { type: "condition", label: "Condition (if / else)", icon: GitBranch, nodeType: "condition" },
      { type: "filter", label: "Filter", icon: Filter, nodeType: "condition" },
      { type: "merge", label: "Merge", icon: Merge, nodeType: "condition" },
    ],
  },
  {
    title: "AI",
    phase: "Phase 3",
    items: [
      { type: "agent", label: "AI agent", icon: Bot, nodeType: "agent" },
      { type: "summarize", label: "Summarize", icon: Braces, nodeType: "agent" },
      { type: "classify", label: "Classify", icon: Sparkles, nodeType: "agent" },
    ],
  },
];

const defaultConfig: Record<PaletteType, Record<string, unknown>> = {
  manual: {},
  webhook: { path: "/incoming" },
  schedule: { interval: "Every weekday", cron: "0 9 * * 1-5" },
  api: { method: "GET", url: "", headers: "{}", body: "{}" },
  email: { to: "", subject: "" },
  slack: { channel: "#automation" },
  database: { destination: "Workflow records" },
  delay: { duration: "5 minutes" },
  condition: { expression: "payload.status === 'ready'" },
  filter: { expression: "payload.active === true" },
  merge: { strategy: "Wait for all paths" },
  agent: { prompt: "", model: "Configured at runtime" },
  summarize: { prompt: "Summarize the input in three bullets." },
  classify: { prompt: "Classify the input by urgency." },
};

const nodeTypes = { workflowNode: WorkflowNode };
const VALID_PALETTE_TYPES = new Set<PaletteType>(
  paletteGroups.flatMap((group) => group.items.map((item) => item.type)),
);

export function NewWorkflowPage() {
  return <WorkflowBuilder isNew />;
}

export function WorkflowBuilderPage() {
  return <WorkflowBuilder />;
}

function WorkflowBuilder({ isNew = false }: { isNew?: boolean }) {
  return (
    <ReactFlowProvider>
      <WorkflowBuilderInner isNew={isNew} />
    </ReactFlowProvider>
  );
}

function WorkflowBuilderInner({ isNew }: { isNew: boolean }) {
  const { id = "" } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const flow = useReactFlow<CanvasNode, CanvasEdge>();
  const canvasRef = useRef<HTMLDivElement>(null);
  const clipboard = useRef<CanvasNode[]>([]);
  const generatedTimers = useRef<number[]>([]);
  const workflowId = useRef(isNew ? `wf_${Date.now()}` : id);
  const hasSavedOnServer = useRef(!isNew);
  const initialAi = isNew && searchParams.get("ai") === "1";
  const initialPrompt = searchParams.get("prompt") ?? "";
  const [name, setName] = useState(isNew ? "Untitled workflow" : "");
  const [description, setDescription] = useState("");
  const [schedule, setSchedule] = useState("Trigger controlled");
  const [errorHandling, setErrorHandling] = useState("Stop and notify");
  const [status, setStatus] = useState<Workflow["status"]>(isNew ? "draft" : "draft");
  const [nodes, setNodes, applyNodeChanges] = useNodesState<CanvasNode>([]);
  const [edges, setEdges, applyEdgeChanges] = useEdgesState<CanvasEdge>([]);
  const nodesRef = useRef<CanvasNode[]>(nodes);
  const edgesRef = useRef<CanvasEdge[]>(edges);
  nodesRef.current = nodes;
  edgesRef.current = edges;
  const edgeReconnectSuccessful = useRef(true);
  const reconnectingEdgeId = useRef<string | null>(null);
  const dragStartPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [isDragOver, setIsDragOver] = useState(false);
  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState("");
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [savedLabel, setSavedLabel] = useState(isNew ? "Draft" : "Saved");
  const [selectedId, setSelectedId] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [paletteSearch, setPaletteSearch] = useState("");
  const [inspectorTab, setInspectorTab] = useState<"settings" | "retry" | "output">("settings");
  const [runLogOpen, setRunLogOpen] = useState(false);
  const [runLog, setRunLog] = useState<RunEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [validationOpen, setValidationOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; runId?: string } | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(initialAi);
  const [aiPrompt, setAiPrompt] = useState(initialAi ? initialPrompt : "");
  const [aiGenerating, setAiGenerating] = useState(false);
  const [proposalIds, setProposalIds] = useState<string[]>([]);
  const historyIndexRef = useRef(isNew ? 0 : -1);
  const [history, setHistory] = useState<{ nodes: CanvasNode[]; edges: CanvasEdge[] }[]>(() =>
    isNew ? [{ nodes: [], edges: [] }] : [],
  );
  const [historyIndex, setHistoryIndex] = useState(isNew ? 0 : -1);

  const selectedNode = nodes.find((node) => node.id === selectedId);
  const blocker = useBlocker(() => dirtyRef.current);

  useEffect(() => {
    if (blocker.state === "blocked") {
      if (window.confirm("You have unsaved changes. Leave the workflow builder?"))
        blocker.proceed();
      else blocker.reset();
    }
  }, [blocker]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (isNew) return;
    workflowId.current = id;
    hasSavedOnServer.current = true;
    getWorkflow(id)
      .then((workflow) => {
        const nodeLookup = new Map(workflow.nodes.map((node) => [node.id, node]));
        const loadedNodes = workflow.nodes.map(apiNodeToCanvas);
        const loadedEdges = workflow.edges.map((edge) =>
          apiEdgeToCanvas(edge, nodeLookup.get(edge.source)),
        );
        nodesRef.current = loadedNodes;
        edgesRef.current = loadedEdges;
        setName(workflow.name);
        setDescription(workflow.description ?? "");
        setSchedule(workflow.schedule ?? "Trigger controlled");
        setErrorHandling(workflow.errorHandling ?? "Stop and notify");
        setStatus(workflow.status);
        setNodes(loadedNodes);
        setEdges(loadedEdges);
        setHistory([{ nodes: structuredClone(loadedNodes), edges: structuredClone(loadedEdges) }]);
        historyIndexRef.current = 0;
        setHistoryIndex(0);
        setLoading(false);
      })
      .catch((reason) => {
        setLoadError(reason instanceof Error ? reason.message : "Workflow could not load.");
        setLoading(false);
      });
  }, [id, isNew]);

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    setDirty(true);
    setSavedLabel("Unsaved changes");
  }, []);

  const snapshot = useCallback(
    (nextNodes = nodesRef.current, nextEdges = edgesRef.current) => {
      setHistory((currentHistory) => {
        const baseIndex = historyIndexRef.current;
        const sliced = baseIndex >= 0 ? currentHistory.slice(0, baseIndex + 1) : [];
        sliced.push({
          nodes: structuredClone(nextNodes),
          edges: structuredClone(nextEdges),
        });
        const bounded = sliced.slice(-30);
        const nextIndex = bounded.length - 1;
        historyIndexRef.current = nextIndex;
        setHistoryIndex(nextIndex);
        return bounded;
      });
    },
    [],
  );

  const persist = useCallback(
    async (showToast = true) => {
      setSaving(true);
      try {
        const wasNew = !hasSavedOnServer.current;
        const workflow = await saveWorkflow(
          {
            id: workflowId.current,
            name: name.trim() || "Untitled workflow",
            description,
            schedule,
            errorHandling,
            status,
            trigger:
              nodes.find((node) => node.data.nodeType === "trigger")?.data.label ?? "Manual trigger",
            updatedAt: new Date().toISOString(),
            nodes: nodes.map(canvasNodeToApi),
            edges: edges.map(canvasEdgeToApi),
          },
          wasNew,
        );
        workflowId.current = workflow.id;
        hasSavedOnServer.current = true;
        dirtyRef.current = false;
        setDirty(false);
        setSavedLabel("Saved");
        if (showToast) setToast({ text: "Workflow saved." });
        if (wasNew) navigate(`/app/workflows/${workflow.id}`, { replace: true });
      } catch (reason) {
        setToast({ text: reason instanceof Error ? reason.message : "Save failed." });
      } finally {
        setSaving(false);
      }
    },
    [description, edges, errorHandling, name, navigate, nodes, schedule, status],
  );

  useEffect(() => {
    if (!dirty || !hasSavedOnServer.current || running) return;
    setSavedLabel("Autosave pending");
    const timer = window.setTimeout(() => void persist(false), 1800);
    return () => window.clearTimeout(timer);
  }, [dirty, persist, running]);

  const onNodesChange = useCallback(
    (changes: NodeChangeset<CanvasNode>) => {
      applyNodeChanges(changes);
      if (changes.toArray().some((change) => change.type !== "select" && change.type !== "dimensions"))
        markDirty();
    },
    [applyNodeChanges, markDirty],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<CanvasEdge>) => {
      applyEdgeChanges(changes);
      if (changes.toArray().some((change) => change.type !== "select")) markDirty();
    },
    [applyEdgeChanges, markDirty],
  );

  const isValidConnection = useCallback(
    (connection: Connection | CanvasEdge) =>
      isValidGraphConnection(
        connection,
        edgesRef.current,
        reconnectingEdgeId.current ?? undefined,
      ),
    [],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!isValidGraphConnection(connection, edgesRef.current)) return;
      const nextEdges = addEdge(
        {
          ...connection,
          id: `edge_${Date.now()}`,
          label: formatEdgeConditionLabel(connection.sourceHandle),
          type: "smoothstep",
          markerEnd: { type: MarkerType.ArrowClosed },
          style: { stroke: "var(--accent-soft)", strokeWidth: 2 },
        },
        edgesRef.current,
      );
      edgesRef.current = nextEdges;
      setEdges(nextEdges);
      markDirty();
      snapshot(nodesRef.current, nextEdges);
    },
    [markDirty, setEdges, snapshot],
  );

  const onReconnectStart = useCallback(
    (_event: ReactMouseEvent, edge: CanvasEdge, _handleType: HandleType) => {
      edgeReconnectSuccessful.current = false;
      reconnectingEdgeId.current = edge.id;
    },
    [],
  );

  const onReconnect: OnReconnect<CanvasEdge> = useCallback(
    (oldEdge, newConnection) => {
      if (!isValidGraphConnection(newConnection, edgesRef.current, oldEdge.id)) return;
      edgeReconnectSuccessful.current = true;
      if (!didEdgeConnectionChange(oldEdge, newConnection)) return;

      const updatedOldEdge: CanvasEdge = {
        ...oldEdge,
        label: formatEdgeConditionLabel(newConnection.sourceHandle),
      };
      const nextEdges = reconnectEdge(updatedOldEdge, newConnection, edgesRef.current, {
        shouldReplaceId: false,
      });
      edgesRef.current = nextEdges;
      setEdges(nextEdges);
      markDirty();
      snapshot(nodesRef.current, nextEdges);
    },
    [markDirty, setEdges, snapshot],
  );

  const onReconnectEnd = useCallback(
    (
      _event: MouseEvent | TouchEvent,
      edge: CanvasEdge,
      _handleType: HandleType,
      _connectionState: FinalConnectionState,
    ) => {
      if (!edgeReconnectSuccessful.current) {
        const nextEdges = edgesRef.current.filter((item) => item.id !== edge.id);
        edgesRef.current = nextEdges;
        setEdges(nextEdges);
        markDirty();
        snapshot(nodesRef.current, nextEdges);
      }
      edgeReconnectSuccessful.current = true;
      reconnectingEdgeId.current = null;
    },
    [markDirty, setEdges, snapshot],
  );

  const onNodeDragStart: OnNodeDrag<CanvasNode> = useCallback((_event, _node, draggedNodes) => {
    dragStartPositionsRef.current = new Map(
      draggedNodes.map((item) => [item.id, { ...item.position }]),
    );
  }, []);

  const onNodeDragStop: OnNodeDrag<CanvasNode> = useCallback(
    (_event, draggedNode, draggedNodes) => {
      const movedList = draggedNodes.length ? draggedNodes : [draggedNode];
      const changed = movedList.some((item) => {
        const initial = dragStartPositionsRef.current.get(item.id);
        return !initial || initial.x !== item.position.x || initial.y !== item.position.y;
      });
      if (!changed) return;

      const movedMap = new Map(movedList.map((item) => [item.id, item.position]));
      const nextNodes = nodesRef.current.map((item) => {
        const position = movedMap.get(item.id);
        return position ? { ...item, position } : item;
      });
      nodesRef.current = nextNodes;
      markDirty();
      snapshot(nextNodes, edgesRef.current);
    },
    [markDirty, snapshot],
  );

  const addPaletteNode = useCallback(
    (type: PaletteType, position?: { x: number; y: number }) => {
      const item = paletteGroups
        .flatMap((group) => group.items)
        .find((entry) => entry.type === type);
      if (!item) return;

      const basePosition = position ?? {
        x: 180 + nodesRef.current.length * 40,
        y: 120 + nodesRef.current.length * 20,
      };
      const next: CanvasNode = {
        id: `node_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        type: "workflowNode",
        position: snapPositionToGrid(basePosition, snapToGrid),
        data: {
          label: item.label,
          paletteType: item.type,
          nodeType: item.nodeType,
          config: structuredClone(defaultConfig[item.type]),
        },
      };
      const nextNodes = [...nodesRef.current, next];
      nodesRef.current = nextNodes;
      setNodes(nextNodes);
      setSelectedId(next.id);
      markDirty();
      snapshot(nextNodes, edgesRef.current);
    },
    [markDirty, setNodes, snapToGrid, snapshot],
  );

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setIsDragOver(false);
    const rawType =
      event.dataTransfer.getData("application/flowforge-node") ||
      event.dataTransfer.getData("text/plain");
    if (!VALID_PALETTE_TYPES.has(rawType as PaletteType)) return;
    const dropPosition = flow.screenToFlowPosition(
      { x: event.clientX, y: event.clientY },
      { snapToGrid, snapGrid: [CANVAS_GRID_SIZE, CANVAS_GRID_SIZE] },
    );
    addPaletteNode(rawType as PaletteType, dropPosition);
  };

  const validate = useCallback(() => {
    const nextIssues: ValidationIssue[] = [];
    const triggerNodes = nodes.filter((node) => node.data.nodeType === "trigger");
    if (!triggerNodes.length) nextIssues.push({ message: "Add at least one trigger node." });
    nodes.forEach((node) => {
      const connected = edges.some((edge) => edge.source === node.id || edge.target === node.id);
      if (nodes.length > 1 && !connected)
        nextIssues.push({ nodeId: node.id, message: `${node.data.label} has no connections.` });
      if (node.data.paletteType === "api" && !String(node.data.config.url ?? "").trim())
        nextIssues.push({
          nodeId: node.id,
          message: `${node.data.label} is missing a required URL.`,
        });
      if (
        ["email", "slack"].includes(node.data.paletteType) &&
        !Object.values(node.data.config).some(Boolean)
      )
        nextIssues.push({
          nodeId: node.id,
          message: `${node.data.label} has missing required fields.`,
        });
    });
    const adjacency = new Map<string, string[]>();
    edges.forEach((edge) =>
      adjacency.set(edge.source, [...(adjacency.get(edge.source) ?? []), edge.target]),
    );
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const hasCycle = (nodeId: string): boolean => {
      if (visiting.has(nodeId)) return true;
      if (visited.has(nodeId)) return false;
      visiting.add(nodeId);
      if ((adjacency.get(nodeId) ?? []).some(hasCycle)) return true;
      visiting.delete(nodeId);
      visited.add(nodeId);
      return false;
    };
    if (nodes.some((node) => hasCycle(node.id)))
      nextIssues.push({ message: "The workflow contains a cycle." });
    setIssues(nextIssues);
    setValidationOpen(true);
    setNodes((current) =>
      current.map((node) => ({
        ...node,
        data: {
          ...node.data,
          issue: nextIssues.find((issue) => issue.nodeId === node.id)?.message,
        },
      })),
    );
    if (!nextIssues.length) setToast({ text: "Validated ✓ No issues found." });
    return nextIssues;
  }, [edges, nodes]);

  const run = async () => {
    const currentIssues = validate();
    if (currentIssues.length) return;
    setRunning(true);
    setRunLogOpen(true);
    setValidationOpen(false);
    const entries: RunEntry[] = [];
    const ordered = orderedNodes(nodes, edges);
    for (let index = 0; index < ordered.length; index += 1) {
      const node = ordered[index];
      const entry: RunEntry = {
        id: node.id,
        label: node.data.label,
        status: "running",
        duration: 0,
        retry: "—",
        input: { sample: true, step: index + 1 },
        output: null,
      };
      entries.push(entry);
      setRunLog([...entries]);
      setNodes((current) =>
        current.map((item) =>
          item.id === node.id ? { ...item, data: { ...item.data, runStatus: "running" } } : item,
        ),
      );
      await wait(430);
      if (index === 1 && ordered.length > 2) {
        entry.status = "failed";
        entry.failed = true;
        entry.retry = "Retry 2/3";
        setRunLog([...entries]);
        setNodes((current) =>
          current.map((item) =>
            item.id === node.id ? { ...item, data: { ...item.data, runStatus: "failed" } } : item,
          ),
        );
        await wait(520);
        entry.status = "retrying";
        setRunLog([...entries]);
        await wait(420);
      }
      entry.status = "success";
      entry.duration = 180 + index * 73;
      entry.output = { ok: true, sample: `Output from ${node.data.label}` };
      entry.failed = false;
      setRunLog([...entries]);
      setNodes((current) =>
        current.map((item) =>
          item.id === node.id ? { ...item, data: { ...item.data, runStatus: "success" } } : item,
        ),
      );
    }
    try {
      if (dirty || !hasSavedOnServer.current) await persist(false);
      const execution = await runWorkflow(workflowId.current);
      setToast({ text: "Preview run complete (simulated)", runId: execution.id });
    } catch {
      setToast({ text: "Preview run complete. Save the workflow to record it." });
    }
    setRunning(false);
  };

  const updateSelected = (changes: Partial<BuilderNodeData>) => {
    setNodes((current) =>
      current.map((node) =>
        node.id === selectedId ? { ...node, data: { ...node.data, ...changes } } : node,
      ),
    );
    markDirty();
  };
  const updateConfig = (key: string, value: unknown) => {
    if (!selectedNode) return;
    updateSelected({ config: { ...selectedNode.data.config, [key]: value } });
  };
  const undo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    const targetIndex = historyIndexRef.current - 1;
    const previous = history[targetIndex];
    if (!previous) return;
    const nextNodes = structuredClone(previous.nodes);
    const nextEdges = structuredClone(previous.edges);
    nodesRef.current = nextNodes;
    edgesRef.current = nextEdges;
    setNodes(nextNodes);
    setEdges(nextEdges);
    historyIndexRef.current = targetIndex;
    setHistoryIndex(targetIndex);
    markDirty();
  }, [history, markDirty, setEdges, setNodes]);

  const redo = useCallback(() => {
    if (historyIndexRef.current >= history.length - 1) return;
    const targetIndex = historyIndexRef.current + 1;
    const next = history[targetIndex];
    if (!next) return;
    const nextNodes = structuredClone(next.nodes);
    const nextEdges = structuredClone(next.edges);
    nodesRef.current = nextNodes;
    edgesRef.current = nextEdges;
    setNodes(nextNodes);
    setEdges(nextEdges);
    historyIndexRef.current = targetIndex;
    setHistoryIndex(targetIndex);
    markDirty();
  }, [history, markDirty, setEdges, setNodes]);

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      const command = event.metaKey || event.ctrlKey;
      if (command && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void persist();
      }
      if (command && event.key.toLowerCase() === "z") {
        event.preventDefault();
        event.shiftKey ? redo() : undo();
      }
      if (command && event.key.toLowerCase() === "c")
        clipboard.current = structuredClone(nodes.filter((node) => node.selected));
      if (command && event.key.toLowerCase() === "v" && clipboard.current.length) {
        event.preventDefault();
        const pasted = clipboard.current.map((node) => ({
          ...node,
          id: `node_${Date.now()}_${Math.random()}`,
          position: snapPositionToGrid(
            { x: node.position.x + 40, y: node.position.y + 40 },
            snapToGrid,
          ),
          selected: true,
        }));
        const nextNodes = [
          ...nodesRef.current.map((node) => ({ ...node, selected: false })),
          ...pasted,
        ];
        nodesRef.current = nextNodes;
        setNodes(nextNodes);
        markDirty();
        snapshot(nextNodes, edgesRef.current);
      }
      if (event.key === "?") setShortcutsOpen(true);
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [markDirty, nodes, persist, redo, setNodes, snapToGrid, snapshot, undo]);

  const generateAiGraph = () => {
    if (!aiPrompt.trim()) return;
    generatedTimers.current.forEach(window.clearTimeout);
    const generated = aiProposal(aiPrompt);
    setAiGenerating(true);
    setProposalIds(generated.nodes.map((node) => node.id));
    generated.nodes.forEach((node, index) => {
      const timer = window.setTimeout(() => {
        setNodes((current) => [...current, node]);
        if (index === generated.nodes.length - 1) {
          setEdges((current) => [...current, ...generated.edges]);
          setAiGenerating(false);
          window.setTimeout(() => flow.fitView({ padding: 0.25, duration: 500 }), 30);
        }
      }, index * 260);
      generatedTimers.current.push(timer);
    });
  };
  const acceptProposal = () => {
    setProposalIds([]);
    setAiOpen(false);
    setAiPrompt("");
    markDirty();
    snapshot(nodesRef.current, edgesRef.current);
    setToast({ text: "Validated ✓ AI workflow added." });
  };
  const discardProposal = () => {
    const ids = new Set(proposalIds);
    setNodes((current) => current.filter((node) => !ids.has(node.id)));
    setEdges((current) => current.filter((edge) => !ids.has(edge.source) && !ids.has(edge.target)));
    setProposalIds([]);
    setAiGenerating(false);
  };

  if (loading)
    return (
      <div className="builder-loading">
        <RotateCcw className="product-spin" />
        <span>Opening visual builder…</span>
      </div>
    );
  if (loadError)
    return (
      <div className="builder-loading">
        <AlertCircle />
        <span>{loadError}</span>
        <Link to="/app/workflows">Back to workflows</Link>
      </div>
    );

  return (
    <div className="workflow-builder">
      <div className="builder-mobile-message">
        <WorkflowIcon />
        <h1 className="display">Best edited on a larger screen</h1>
        <p>
          You can review this workflow here, but canvas editing is designed for a tablet or desktop.
        </p>
        <Link to="/app/workflows">Back to workflows</Link>
      </div>
      <header className="builder-topbar">
        <button
          onClick={() =>
            dirty
              ? window.confirm("Leave without saving your changes?") && navigate("/app/workflows")
              : navigate("/app/workflows")
          }
          aria-label="Back to workflows"
        >
          <ArrowLeft />
        </button>
        <div className="builder-title">
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              markDirty();
            }}
            aria-label="Workflow name"
          />
          <span className={`builder-save-state ${dirty ? "unsaved" : ""}`}>
            {saving ? "Saving…" : savedLabel}
          </span>
        </div>
        <div className="builder-tool-group">
          <button onClick={undo} disabled={historyIndex <= 0} aria-label="Undo">
            <Undo2 />
          </button>
          <button onClick={redo} disabled={historyIndex >= history.length - 1} aria-label="Redo">
            <Redo2 />
          </button>
        </div>
        <div className="builder-tool-group">
          <button type="button" onClick={() => flow.zoomOut()} aria-label="Zoom out" title="Zoom out">
            <ZoomOut />
          </button>
          <ZoomReadout onFit={() => flow.fitView({ padding: 0.2 })} />
          <button type="button" onClick={() => flow.zoomIn()} aria-label="Zoom in" title="Zoom in">
            <ZoomIn />
          </button>
        </div>
        <button className="builder-text-button" onClick={() => setShortcutsOpen(true)}>
          <CircleHelp />
          Shortcuts
        </button>
        <Link className="builder-text-button" to={`/app/executions?workflow=${workflowId.current}`}>
          <History />
          History
        </Link>
        <div className="builder-top-spacer" />
        <button className="builder-text-button" onClick={() => validate()}>
          <Check />
          Validate
        </button>
        <button className="builder-text-button" onClick={() => void persist()} disabled={saving}>
          <Save />
          Save
        </button>
        <label className="builder-active-toggle">
          <input
            type="checkbox"
            checked={status === "active"}
            onChange={(event) => {
              setStatus(event.target.checked ? "active" : "paused");
              markDirty();
            }}
          />
          <span />
          <b>Active</b>
        </label>
        <button
          className="builder-run-button"
          onClick={() => void run()}
          disabled={running}
          title="Simulated local preview (real execution runs in B6)"
        >
          <Zap />
          {running ? "Previewing…" : "Run preview"}
        </button>
      </header>
      <div className="builder-workspace">
        <aside className={`builder-palette ${paletteOpen ? "" : "collapsed"}`}>
          <header>
            <div>
              <strong>Nodes</strong>
              <small>Drag or click to add</small>
            </div>
            <button
              onClick={() => setPaletteOpen(!paletteOpen)}
              aria-label={paletteOpen ? "Collapse node palette" : "Expand node palette"}
            >
              {paletteOpen ? <ChevronLeft /> : <ChevronRight />}
            </button>
          </header>
          {paletteOpen && (
            <>
              <label className="builder-palette-search">
                <Search />
                <input
                  value={paletteSearch}
                  onChange={(event) => setPaletteSearch(event.target.value)}
                  placeholder="Search nodes…"
                />
              </label>
              <div className="builder-palette-groups">
                {paletteGroups.map((group) => {
                  const items = group.items.filter((item) =>
                    item.label.toLowerCase().includes(paletteSearch.toLowerCase()),
                  );
                  if (!items.length) return null;
                  return (
                    <section key={group.title}>
                      <header>
                        <span>{group.title}</span>
                        {group.phase && <small>{group.phase}</small>}
                      </header>
                      {items.map((item) => (
                        <button
                          type="button"
                          draggable
                          onDragStart={(event) => {
                            event.dataTransfer.setData("application/flowforge-node", item.type);
                            event.dataTransfer.setData("text/plain", item.type);
                            event.dataTransfer.effectAllowed = "move";
                          }}
                          onDragEnd={() => setIsDragOver(false)}
                          onClick={() => addPaletteNode(item.type)}
                          key={item.type}
                        >
                          <item.icon />
                          <span>{item.label}</span>
                          <Plus />
                        </button>
                      ))}
                    </section>
                  );
                })}
              </div>
            </>
          )}
        </aside>
        <main
          className={`builder-canvas ${isDragOver ? "drag-over" : ""}`}
          ref={canvasRef}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as globalThis.Node | null)) {
              setIsDragOver(false);
            }
          }}
        >
          <ReactFlow<CanvasNode, CanvasEdge>
            nodes={nodes}
            edges={edges.map((edge) => ({ ...edge, animated: running }))}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onReconnect={onReconnect}
            onReconnectStart={onReconnectStart}
            onReconnectEnd={onReconnectEnd}
            isValidConnection={isValidConnection}
            onNodeDragStart={onNodeDragStart}
            onNodeDragStop={onNodeDragStop}
            onNodeClick={(_, node) => setSelectedId(node.id)}
            onPaneClick={() => setSelectedId("")}
            onDrop={onDrop}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              if (!isDragOver) setIsDragOver(true);
            }}
            nodesDraggable
            nodesConnectable
            edgesReconnectable
            reconnectRadius={24}
            fitView
            snapToGrid={snapToGrid}
            snapGrid={[CANVAS_GRID_SIZE, CANVAS_GRID_SIZE]}
            panOnDrag
            zoomOnScroll
            zoomOnPinch
            autoPanOnNodeDrag
            autoPanOnConnect
            minZoom={0.3}
            maxZoom={1.8}
            multiSelectionKeyCode={["Meta", "Control"]}
            panActivationKeyCode="Space"
            deleteKeyCode={["Backspace", "Delete"]}
            defaultEdgeOptions={{
              type: "smoothstep",
              markerEnd: { type: MarkerType.ArrowClosed },
              style: { stroke: "var(--accent-soft)", strokeWidth: 2 },
            }}
          >
            <Background
              color="var(--grid-dot)"
              gap={CANVAS_GRID_SIZE}
              size={snapToGrid ? 1.15 : 0.75}
              variant={BackgroundVariant.Dots}
            />
            <MiniMap
              nodeColor={(node) =>
                node.data.runStatus === "success"
                  ? "var(--success)"
                  : node.data.runStatus === "failed"
                    ? "var(--error)"
                    : "var(--sand-deep)"
              }
              maskColor="color-mix(in srgb, var(--bg) 70%, transparent)"
              pannable
              zoomable
            />
          </ReactFlow>
          {!nodes.length && (
            <div className="builder-empty-canvas">
              <span>
                <MousePointerClick />
              </span>
              <h2 className="display">Add a trigger to begin</h2>
              <p>Drag or choose Manual, Webhook, or Schedule from the node palette.</p>
              <Link to="/app/templates">
                Start from a template <ArrowLeft />
              </Link>
            </div>
          )}
          {validationOpen && (
            <ValidationPanel
              issues={issues}
              onClose={() => setValidationOpen(false)}
              onSelect={setSelectedId}
            />
          )}
          <div className="builder-canvas-controls">
            <button
              type="button"
              onClick={() => flow.zoomIn()}
              aria-label="Zoom in"
              title="Zoom in"
            >
              <ZoomIn />
            </button>
            <button
              type="button"
              onClick={() => flow.zoomOut()}
              aria-label="Zoom out"
              title="Zoom out"
            >
              <ZoomOut />
            </button>
            <button
              type="button"
              onClick={() => flow.fitView({ padding: 0.2 })}
              aria-label="Fit view"
              title="Fit view"
            >
              <Maximize2 />
            </button>
            <button
              type="button"
              aria-pressed={snapToGrid}
              onClick={() => setSnapToGrid((current) => !current)}
              aria-label={snapToGrid ? "Disable snap to grid" : "Enable snap to grid"}
              title={snapToGrid ? "Snap to grid: On (20px)" : "Snap to grid: Off"}
            >
              <Grid2X2 />
            </button>
          </div>
          <button className="builder-ai-fab" onClick={() => setAiOpen(true)}>
            <Sparkles />
            <span>AI assistant</span>
            <small>Phase 3</small>
          </button>
        </main>
        <Inspector
          node={selectedNode}
          tab={inspectorTab}
          setTab={setInspectorTab}
          name={name}
          description={description}
          schedule={schedule}
          errorHandling={errorHandling}
          setName={(value) => {
            setName(value);
            markDirty();
          }}
          setDescription={(value) => {
            setDescription(value);
            markDirty();
          }}
          setSchedule={(value) => {
            setSchedule(value);
            markDirty();
          }}
          setErrorHandling={(value) => {
            setErrorHandling(value);
            markDirty();
          }}
          updateNode={updateSelected}
          updateConfig={updateConfig}
          close={() => setSelectedId("")}
        />
      </div>
      <RunLog
        open={runLogOpen}
        entries={runLog}
        running={running}
        toggle={() => setRunLogOpen(!runLogOpen)}
        rerun={(entry) =>
          setRunLog((current) =>
            current.map((item) =>
              item.id === entry.id
                ? {
                    ...item,
                    status: "success",
                    failed: false,
                    retry: "Retry 3/3",
                    output: { ok: true, rerun: true },
                  }
                : item,
            ),
          )
        }
      />
      {aiOpen && (
        <AiAssistant
          prompt={aiPrompt}
          setPrompt={setAiPrompt}
          generating={aiGenerating}
          proposal={proposalIds.length > 0}
          generate={generateAiGraph}
          accept={acceptProposal}
          discard={discardProposal}
          close={() => {
            if (!proposalIds.length) setAiOpen(false);
          }}
        />
      )}
      {shortcutsOpen && <ShortcutsDialog close={() => setShortcutsOpen(false)} />}
      {toast && (
        <div className="builder-toast" role="status">
          <Check />
          <span>{toast.text}</span>
          {toast.runId && (
            <Link to={`/app/executions/${toast.runId}`}>
              View details <ChevronRight />
            </Link>
          )}
          <button onClick={() => setToast(null)}>
            <X />
          </button>
        </div>
      )}
    </div>
  );
}

function WorkflowNode({ data, selected }: NodeProps<CanvasNode>) {
  const item = paletteGroups
    .flatMap((group) => group.items)
    .find((entry) => entry.type === data.paletteType);
  const Icon = item?.icon ?? Play;
  const condition = data.paletteType === "condition";
  return (
    <article
      className={`canvas-workflow-node ${selected ? "selected" : ""} ${data.runStatus ? `run-${data.runStatus}` : ""} ${data.issue ? "invalid" : ""} ${data.generated ? "generated" : ""}`}
    >
      <Handle type="target" position={Position.Left} />
      <header>
        <span>
          <Icon />
        </span>
        <small>{data.nodeType}</small>
        <i className={data.runStatus ? `status-${data.runStatus}` : ""} />
      </header>
      <strong>{data.label}</strong>
      <p>{nodeSummary(data)}</p>
      {data.issue && (
        <span className="canvas-node-issue" title={data.issue}>
          <AlertCircle />
        </span>
      )}
      {condition ? (
        <div className="condition-handles">
          <span>
            True
            <Handle id="true" type="source" position={Position.Right} />
          </span>
          <span>
            False
            <Handle id="false" type="source" position={Position.Right} />
          </span>
        </div>
      ) : (
        <Handle type="source" position={Position.Right} />
      )}
    </article>
  );
}

function Inspector({
  node,
  tab,
  setTab,
  name,
  description,
  schedule,
  errorHandling,
  setName,
  setDescription,
  setSchedule,
  setErrorHandling,
  updateNode,
  updateConfig,
  close,
}: {
  node?: CanvasNode;
  tab: "settings" | "retry" | "output";
  setTab: (tab: "settings" | "retry" | "output") => void;
  name: string;
  description: string;
  schedule: string;
  errorHandling: string;
  setName: (value: string) => void;
  setDescription: (value: string) => void;
  setSchedule: (value: string) => void;
  setErrorHandling: (value: string) => void;
  updateNode: (changes: Partial<BuilderNodeData>) => void;
  updateConfig: (key: string, value: unknown) => void;
  close: () => void;
}) {
  return (
    <aside className="builder-inspector">
      <header>
        <div>
          <small>{node ? "Node inspector" : "Workflow settings"}</small>
          <strong>{node?.data.label ?? name}</strong>
        </div>
        {node && (
          <button onClick={close}>
            <X />
          </button>
        )}
      </header>
      {node && (
        <nav>
          {(["settings", "retry", "output"] as const).map((item) => (
            <button
              className={tab === item ? "active" : ""}
              onClick={() => setTab(item)}
              key={item}
            >
              {item === "retry" ? (
                <>
                  {item}
                  <small>Phase 2</small>
                </>
              ) : (
                item
              )}
            </button>
          ))}
        </nav>
      )}
      <div className="builder-inspector-body">
        {!node ? (
          <WorkflowSettings
            name={name}
            description={description}
            schedule={schedule}
            errorHandling={errorHandling}
            setName={setName}
            setDescription={setDescription}
            setSchedule={setSchedule}
            setErrorHandling={setErrorHandling}
          />
        ) : tab === "settings" ? (
          <NodeSettings node={node} updateNode={updateNode} updateConfig={updateConfig} />
        ) : tab === "retry" ? (
          <RetrySettings node={node} updateConfig={updateConfig} />
        ) : (
          <OutputSample node={node} />
        )}
      </div>
    </aside>
  );
}

function WorkflowSettings({
  name,
  description,
  schedule,
  errorHandling,
  setName,
  setDescription,
  setSchedule,
  setErrorHandling,
}: {
  name: string;
  description: string;
  schedule: string;
  errorHandling: string;
  setName: (value: string) => void;
  setDescription: (value: string) => void;
  setSchedule: (value: string) => void;
  setErrorHandling: (value: string) => void;
}) {
  return (
    <div className="inspector-fields">
      <label>
        Name
        <input value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label>
        Description
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="What does this workflow automate?"
          rows={4}
        />
      </label>
      <label>
        Schedule
        <select value={schedule} onChange={(event) => setSchedule(event.target.value)}>
          <option>Trigger controlled</option>
          <option>Weekdays</option>
          <option>Hourly</option>
        </select>
      </label>
      <label>
        Error handling
        <select value={errorHandling} onChange={(event) => setErrorHandling(event.target.value)}>
          <option>Stop and notify</option>
          <option>Continue next step</option>
          <option>Run fallback path</option>
        </select>
      </label>
    </div>
  );
}

function NodeSettings({
  node,
  updateNode,
  updateConfig,
}: {
  node: CanvasNode;
  updateNode: (changes: Partial<BuilderNodeData>) => void;
  updateConfig: (key: string, value: unknown) => void;
}) {
  const config = node.data.config;
  return (
    <div className="inspector-fields">
      <label>
        Node label
        <input
          value={node.data.label}
          onChange={(event) => updateNode({ label: event.target.value })}
        />
      </label>
      {node.data.paletteType === "api" && (
        <>
          <label>
            Method
            <select
              value={String(config.method ?? "GET")}
              onChange={(event) => updateConfig("method", event.target.value)}
            >
              <option>GET</option>
              <option>POST</option>
              <option>PUT</option>
              <option>DELETE</option>
            </select>
          </label>
          <label>
            URL
            <input
              value={String(config.url ?? "")}
              onChange={(event) => updateConfig("url", event.target.value)}
              placeholder="https://api.example.com/items"
            />
          </label>
          <label>
            Headers
            <textarea
              value={String(config.headers ?? "{}")}
              onChange={(event) => updateConfig("headers", event.target.value)}
              rows={3}
            />
          </label>
          <label>
            Body
            <textarea
              value={String(config.body ?? "{}")}
              onChange={(event) => updateConfig("body", event.target.value)}
              rows={4}
            />
          </label>
        </>
      )}
      {node.data.paletteType === "schedule" && (
        <>
          <label>
            Interval
            <select
              value={String(config.interval ?? "")}
              onChange={(event) => updateConfig("interval", event.target.value)}
            >
              <option>Every weekday</option>
              <option>Every hour</option>
              <option>Custom cron</option>
            </select>
          </label>
          <label>
            Cron expression
            <input
              value={String(config.cron ?? "")}
              onChange={(event) => updateConfig("cron", event.target.value)}
            />
          </label>
        </>
      )}
      {["condition", "filter"].includes(node.data.paletteType) && (
        <label>
          Expression
          <textarea
            value={String(config.expression ?? "")}
            onChange={(event) => updateConfig("expression", event.target.value)}
            rows={5}
          />
          <small>Use dot notation, operators, and quoted values.</small>
        </label>
      )}
      {["agent", "summarize", "classify"].includes(node.data.paletteType) && (
        <label>
          Instructions
          <textarea
            value={String(config.prompt ?? "")}
            onChange={(event) => updateConfig("prompt", event.target.value)}
            rows={6}
          />
        </label>
      )}
      {!["api", "schedule", "condition", "filter", "agent", "summarize", "classify"].includes(
        node.data.paletteType,
      ) && (
        <label>
          Configuration
          <textarea
            value={JSON.stringify(config, null, 2)}
            onChange={(event) => {
              try {
                updateNode({ config: JSON.parse(event.target.value) });
              } catch {
                /* Keep the previous valid object. */
              }
            }}
            rows={7}
          />
        </label>
      )}
    </div>
  );
}

function RetrySettings({
  node,
  updateConfig,
}: {
  node: CanvasNode;
  updateConfig: (key: string, value: unknown) => void;
}) {
  return (
    <div className="inspector-fields">
      <div className="inspector-phase-note">
        <RotateCcw />
        <span>
          <strong>Resilient retries</strong>
          <small>Phase 2 capability</small>
        </span>
      </div>
      <label>
        Maximum attempts
        <input
          type="number"
          min="1"
          max="10"
          value={String(node.data.config.maxAttempts ?? 3)}
          onChange={(event) => updateConfig("maxAttempts", Number(event.target.value))}
        />
      </label>
      <label>
        Backoff
        <select
          value={String(node.data.config.backoff ?? "Exponential")}
          onChange={(event) => updateConfig("backoff", event.target.value)}
        >
          <option>Exponential</option>
          <option>Fixed delay</option>
          <option>None</option>
        </select>
      </label>
      <label className="inspector-toggle">
        <input
          type="checkbox"
          defaultChecked
          onChange={(event) => updateConfig("retryOnFailure", event.target.checked)}
        />
        <span />
        <b>Retry on failure</b>
      </label>
    </div>
  );
}

function OutputSample({ node }: { node: CanvasNode }) {
  const output =
    node.data.runStatus === "success"
      ? { ok: true, node: node.data.label, sample: "Last run output" }
      : { message: "Run the workflow to inspect sample output." };
  return (
    <div className="inspector-output">
      <span>Last run sample</span>
      <pre>{JSON.stringify(output, null, 2)}</pre>
    </div>
  );
}

function ValidationPanel({
  issues,
  onClose,
  onSelect,
}: {
  issues: ValidationIssue[];
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  return (
    <aside className={`builder-validation ${issues.length ? "has-issues" : ""}`}>
      <header>
        <div>
          {issues.length ? <AlertCircle /> : <Check />}
          <strong>
            {issues.length
              ? `${issues.length} validation issue${issues.length === 1 ? "" : "s"}`
              : "Workflow validated"}
          </strong>
        </div>
        <button onClick={onClose}>
          <X />
        </button>
      </header>
      {issues.length ? (
        <ul>
          {issues.map((issue, index) => (
            <li key={`${issue.message}-${index}`}>
              <button onClick={() => issue.nodeId && onSelect(issue.nodeId)}>
                {issue.message}
                <ChevronRight />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>Every node is connected and required fields are complete.</p>
      )}
    </aside>
  );
}

function RunLog({
  open,
  entries,
  running,
  toggle,
  rerun,
}: {
  open: boolean;
  entries: RunEntry[];
  running: boolean;
  toggle: () => void;
  rerun: (entry: RunEntry) => void;
}) {
  return (
    <section className={`builder-run-log ${open ? "open" : ""}`}>
      <button className="run-log-handle" onClick={toggle}>
        {open ? <PanelBottomClose /> : <PanelBottomOpen />}
        <strong>Run log (Local preview)</strong>
        {running && (
          <span>
            <i />
            Live
          </span>
        )}
        <small>{entries.length} steps</small>
        <ChevronDown />
      </button>
      {open && (
        <div className="run-log-entries">
          {!entries.length ? (
            <p>
              Run a local preview to inspect simulated step-level input, output, retries, and
              duration.
            </p>
          ) : (
            entries.map((entry, index) => (
              <details key={entry.id}>
                <summary>
                  <span className={`status-${entry.status}`}>
                    <i />
                    {index + 1}
                  </span>
                  <strong>{entry.label}</strong>
                  <b className={`status-${entry.status}`}>{entry.status}</b>
                  <small>{entry.duration ? `${entry.duration}ms` : "In progress"}</small>
                  <em>{entry.retry}</em>
                  <ChevronDown />
                </summary>
                <div>
                  <section>
                    <span>Input</span>
                    <pre>{JSON.stringify(entry.input, null, 2)}</pre>
                  </section>
                  <section>
                    <span>Output</span>
                    <pre>{JSON.stringify(entry.output, null, 2)}</pre>
                  </section>
                  {entry.failed && (
                    <button onClick={() => rerun(entry)}>
                      <RotateCcw />
                      Re-run this step
                    </button>
                  )}
                </div>
              </details>
            ))
          )}
        </div>
      )}
    </section>
  );
}

function AiAssistant({
  prompt,
  setPrompt,
  generating,
  proposal,
  generate,
  accept,
  discard,
  close,
}: {
  prompt: string;
  setPrompt: (value: string) => void;
  generating: boolean;
  proposal: boolean;
  generate: () => void;
  accept: () => void;
  discard: () => void;
  close: () => void;
}) {
  return (
    <aside className="builder-ai-panel">
      <header>
        <span>
          <Sparkles />
        </span>
        <div>
          <small>Phase 3</small>
          <strong>AI assistant</strong>
        </div>
        <button onClick={close}>
          <X />
        </button>
      </header>
      <div className="ai-chat">
        <div className="ai-message">
          <Bot />
          <p>
            Describe the automation you want. I’ll draft a validated graph you can inspect before
            accepting.
          </p>
        </div>
        {proposal && (
          <div className="ai-message proposal">
            <Check />
            <p>
              <strong>Validated ✓</strong>I generated a connected trigger, processing step,
              condition, and action on the canvas.
            </p>
          </div>
        )}
      </div>
      <div className="ai-composer">
        <textarea
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="When a support request arrives, classify urgency and alert the team…"
          rows={4}
        />
        {proposal ? (
          <div>
            <button onClick={discard}>Discard</button>
            <button className="primary" onClick={accept}>
              <Check />
              Accept graph
            </button>
          </div>
        ) : (
          <button className="primary" onClick={generate} disabled={generating || !prompt.trim()}>
            {generating ? <RotateCcw className="product-spin" /> : <Sparkles />}
            {generating ? "Building graph…" : "Generate workflow"}
          </button>
        )}
      </div>
    </aside>
  );
}

function ZoomReadout({ onFit }: { onFit: () => void }) {
  const { zoom } = useViewport();
  const zoomPercent = Math.round(zoom * 100);
  return (
    <button
      type="button"
      onClick={onFit}
      className="builder-zoom-value"
      aria-label={`Zoom ${zoomPercent}%, fit view`}
      title="Fit workflow to canvas"
    >
      {zoomPercent}%
    </button>
  );
}

function ShortcutsDialog({ close }: { close: () => void }) {
  const shortcuts = [
    ["Save", "⌘ / Ctrl + S"],
    ["Undo", "⌘ / Ctrl + Z"],
    ["Redo", "⌘ / Ctrl + Shift + Z"],
    ["Copy / paste", "⌘ / Ctrl + C / V"],
    ["Reconnect edge", "Drag edge endpoint"],
    ["Pan canvas", "Drag empty canvas / Space + drag"],
    ["Zoom canvas", "Scroll / Pinch"],
    ["Delete selection", "Delete / Backspace"],
  ];
  return (
    <div
      className="builder-dialog-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && close()}
    >
      <section className="builder-shortcuts">
        <header>
          <div>
            <CircleHelp />
            <h2 className="display">Keyboard shortcuts</h2>
          </div>
          <button onClick={close}>
            <X />
          </button>
        </header>
        {shortcuts.map(([label, keys]) => (
          <div key={label}>
            <span>{label}</span>
            <kbd>{keys}</kbd>
          </div>
        ))}
      </section>
    </div>
  );
}

function apiNodeToCanvas(node: ApiNode): CanvasNode {
  const paletteType = inferPaletteType(node);
  return {
    id: node.id,
    type: "workflowNode",
    position: node.position,
    data: { label: node.label, nodeType: node.type, paletteType, config: node.config },
  };
}

function canvasNodeToApi(node: CanvasNode): ApiNode {
  return {
    id: node.id,
    type: node.data.nodeType,
    label: node.data.label,
    position: node.position,
    config: node.data.config,
  };
}

function apiEdgeToCanvas(edge: ApiEdge, sourceNode?: ApiNode): CanvasEdge {
  const sourceHandle = resolveApiEdgeSourceHandle(edge, sourceNode);
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    ...(sourceHandle ? { sourceHandle } : {}),
    ...(edge.targetHandle ? { targetHandle: edge.targetHandle } : {}),
    label: edge.condition ?? formatEdgeConditionLabel(sourceHandle),
    type: "smoothstep",
    markerEnd: { type: MarkerType.ArrowClosed },
    style: { stroke: "var(--accent-soft)", strokeWidth: 2 },
  };
}

function canvasEdgeToApi(edge: CanvasEdge): ApiEdge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    ...(edge.sourceHandle ? { sourceHandle: edge.sourceHandle } : {}),
    ...(edge.targetHandle ? { targetHandle: edge.targetHandle } : {}),
    condition: typeof edge.label === "string" ? edge.label : undefined,
  };
}

function inferPaletteType(node: ApiNode): PaletteType {
  const text = `${node.label} ${JSON.stringify(node.config)}`.toLowerCase();
  if (node.type === "trigger")
    return text.includes("webhook")
      ? "webhook"
      : text.includes("cron") || text.includes("monday")
        ? "schedule"
        : "manual";
  if (node.type === "api") return "api";
  if (node.type === "condition")
    return text.includes("merge") || "strategy" in (node.config ?? {})
      ? "merge"
      : text.includes("filter")
        ? "filter"
        : "condition";
  if (node.type === "agent")
    return text.includes("summar") ? "summarize" : text.includes("classif") ? "classify" : "agent";
  if (text.includes("email")) return "email";
  if (text.includes("slack") || text.includes("alert")) return "slack";
  if (text.includes("sheet") || text.includes("database") || text.includes("log"))
    return "database";
  return "delay";
}

function nodeSummary(data: BuilderNodeData) {
  if (data.paletteType === "api")
    return `${data.config.method ?? "GET"} · ${data.config.url || "URL required"}`;
  if (data.paletteType === "schedule") return String(data.config.interval ?? "Configure schedule");
  if (["condition", "filter"].includes(data.paletteType))
    return String(data.config.expression ?? "Add expression");
  return Object.values(data.config).find(Boolean)?.toString() ?? "Ready to configure";
}

function orderedNodes(nodes: CanvasNode[], edges: CanvasEdge[]) {
  const trigger = nodes.find((node) => node.data.nodeType === "trigger");
  if (!trigger) return nodes;
  const ordered: CanvasNode[] = [];
  const visited = new Set<string>();
  const visit = (node: CanvasNode) => {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    ordered.push(node);
    edges
      .filter((edge) => edge.source === node.id)
      .forEach((edge) => {
        const next = nodes.find((item) => item.id === edge.target);
        if (next) visit(next);
      });
  };
  visit(trigger);
  nodes.forEach(visit);
  return ordered;
}

function aiProposal(prompt: string): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
  const stamp = Date.now();
  const specs: { type: PaletteType; label: string; nodeType: NodeType }[] = [
    { type: "webhook", label: "Receive request", nodeType: "trigger" },
    { type: "classify", label: "Classify request", nodeType: "agent" },
    { type: "condition", label: "Needs attention?", nodeType: "condition" },
    { type: "slack", label: "Alert the team", nodeType: "action" },
  ];
  const nodes = specs.map((spec, index): CanvasNode => ({
    id: `ai_${stamp}_${index}`,
    type: "workflowNode",
    position: { x: 100 + index * 240, y: index === 3 ? 100 : 180 },
    data: {
      label: spec.label,
      paletteType: spec.type,
      nodeType: spec.nodeType,
      config: { ...defaultConfig[spec.type], prompt },
      generated: true,
    },
  }));
  const edges = nodes.slice(1).map((node, index): CanvasEdge => ({
    id: `ai_edge_${stamp}_${index}`,
    source: nodes[index].id,
    target: node.id,
    ...(index === 2 ? { sourceHandle: "true", label: "True" } : {}),
    type: "smoothstep",
    markerEnd: { type: MarkerType.ArrowClosed },
    style: { stroke: "var(--accent-soft)", strokeWidth: 2 },
  }));
  return { nodes, edges };
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
