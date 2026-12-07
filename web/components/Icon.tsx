import {
  Activity, AlertTriangle, BarChart3, Bell, Brain, Check, Clock, Database, Download, Eraser, FileText, FolderOpen, Folder, History, Home,
  LineChart, Map, Menu, MessageSquare, Minus, Moon, Pencil, Play, Puzzle, Receipt, Save, Send, Settings, ShieldCheck, Sparkles, Square,
  StickyNote, Sun, Target, Trash2, TrendingDown, TrendingUp, TreePine, Upload, X, type LucideIcon,
} from "lucide-react";

const ICONES: Record<string, LucideIcon> = {
  home: Home, database: Database, eraser: Eraser, puzzle: Puzzle, chart: BarChart3, line: LineChart, target: Target, trend: TrendingUp,
  brain: Brain, message: MessageSquare, file: FileText, history: History, settings: Settings, folder: Folder, folderopen: FolderOpen, bell: Bell,
  sun: Sun, moon: Moon, menu: Menu, sparkles: Sparkles, upload: Upload, download: Download, trash: Trash2, save: Save, check: Check, x: X,
  pencil: Pencil, play: Play, stop: Square, send: Send, shield: ShieldCheck, clock: Clock, alert: AlertTriangle, receipt: Receipt, down: TrendingDown,
  activity: Activity, map: Map, tree: TreePine, note: StickyNote, minus: Minus,
};

/** Icône vectorielle (trait fin, style professionnel). `m` ajoute un espace avant le texte qui suit. */
export function Ic({ n, s = 18, m = false }: { n: string; s?: number; m?: boolean }) {
  const C = ICONES[n];
  return C ? <C size={s} strokeWidth={1.9} aria-hidden className={m ? "ic ic-m" : "ic"} /> : null;
}
