import {
  Activity, AppWindow, BookOpen, Box, Boxes, Braces, Cable, CircleDot, Cloud, Cpu, Database, FileCode2, FileText,
  FlaskConical, GitBranch, Globe, Layers, ListChecks, MessagesSquare, Network, Radio, Scale, Server, ShieldCheck,
  Siren, SquareStack, Waypoints, Workflow, Zap, Target, Route, Table2, OctagonAlert, Gauge, type LucideIcon,
} from "lucide-react";

/**
 * Icons addressable by name from configuration and content. Keeping an
 * explicit allow-list keeps bundles small and the visual language consistent.
 */
export const icons: Record<string, LucideIcon> = {
  activity: Activity,
  app: AppWindow,
  book: BookOpen,
  box: Box,
  boxes: Boxes,
  braces: Braces,
  cable: Cable,
  dot: CircleDot,
  cloud: Cloud,
  cpu: Cpu,
  database: Database,
  code: FileCode2,
  file: FileText,
  flask: FlaskConical,
  branch: GitBranch,
  globe: Globe,
  layers: Layers,
  checklist: ListChecks,
  messages: MessagesSquare,
  network: Network,
  radio: Radio,
  scale: Scale,
  server: Server,
  shield: ShieldCheck,
  siren: Siren,
  stack: SquareStack,
  waypoints: Waypoints,
  workflow: Workflow,
  zap: Zap,
  target: Target,
  route: Route,
  table: Table2,
  octagon: OctagonAlert,
  gauge: Gauge,
};

export function Icon({ name, className, size = 16 }: { name?: string; className?: string; size?: number }) {
  const C = (name && icons[name]) || Box;
  return <C className={className} size={size} strokeWidth={1.75} aria-hidden />;
}
