import type { TrackDocument } from "./track";
export type Choice = "mine" | "incoming" | "both";
export interface Conflict {
  key: string;
  mine: unknown;
  incoming: unknown;
  both: boolean;
  requiredBy?: string;
}
export interface Revision {
  oid: string;
  parents: string[];
  author: string;
  time: number;
  title: string;
  labels: string[];
}
export interface Status {
  branch: string;
  head: string;
  remote?: string;
  ahead: number;
  behind: number;
  branches: string[];
  tags: string[];
  baseline?: TrackDocument[];
  changes: string[];
  history: Revision[];
  size: number;
  blocked?: string;
  external: boolean;
  outgoing: string[];
}
export interface Detail {
  tracks: TrackDocument[];
  changes: string[];
  files: string[];
  merged?: boolean;
}
export type Operation =
  | "restore"
  | "track"
  | "merge"
  | "undo"
  | "pull"
  | "switch"
  | "branch"
  | "delete"
  | "tag";
export interface Apply {
  op: Operation;
  ref: string;
  head: string;
  track?: string;
  choices?: Record<string, Choice>;
  incoming?: string;
}
export interface Outcome {
  conflicts?: Conflict[];
  incoming?: string;
  mine?: TrackDocument[];
  theirs?: TrackDocument[];
  message?: string;
}
export interface Account {
  login?: string;
  clientId?: string;
  code?: string;
  interval?: number;
  sessionOnly?: boolean;
}
export type CloudAction =
  | "account"
  | "signin"
  | "poll"
  | "signout"
  | "list"
  | "clone"
  | "create"
  | "connect"
  | "disconnect"
  | "fetch"
  | "push"
  | "pushTag"
  | "members"
  | "invite"
  | "remove";
export interface CloudRequest {
  action: CloudAction;
  dir?: string;
  value?: string;
  viewer?: boolean;
  head?: string;
}
export interface CloudResult extends Account {
  repos?: string[];
  dir?: string;
  org?: boolean;
  admin?: boolean;
  activity?: { oid: string; login: string; avatar: string }[];
  members?: { login: string; role: string; avatar: string }[];
  message?: string;
}
