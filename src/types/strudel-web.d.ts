declare module "@strudel/web" {
  export interface InitStrudelOptions {
    audioContext?: AudioContext;
    prebake?: () => Promise<unknown> | unknown;
    miniAllStrings?: boolean;
    onEvalError?: (err: unknown) => void;
    setInterval?: (fn: () => void, ms: number) => number;
    clearInterval?: (id: number) => void;
    latency?: number;
    [key: string]: unknown;
  }

  export interface StrudelRepl {
    scheduler: {
      now: () => number;
      getTime: () => number;
      started: boolean;
      stop: () => void;
      latency?: number;
    };
    evaluate: (code: string, autoplay?: boolean) => Promise<unknown>;
    stop: () => void;
  }

  export interface SuperdoughOrbit {
    output: GainNode;
    summingNode: GainNode;
    audioContext: BaseAudioContext;
    disconnect: () => void;
  }

  export interface SuperdoughOutputNode {
    channelMerger: ChannelMergerNode;
    destinationGain: GainNode;
    reset: () => void;
    disconnect: () => void;
  }

  export interface SuperdoughAudioControllerLike {
    audioContext: BaseAudioContext;
    output: SuperdoughOutputNode;
    nodes: Record<number, SuperdoughOrbit | undefined>;
    getOrbit: (orbitNum: number, channels?: number[]) => SuperdoughOrbit;
    reset: () => void;
  }

  export function initStrudel(options?: InitStrudelOptions): Promise<StrudelRepl>;
  export function initAudio(options?: Record<string, unknown>): Promise<void>;
  export function superdough(
    value: Record<string, unknown>,
    t: number,
    hapDuration: number,
    cps?: number,
    cycle?: number
  ): Promise<unknown> | void;
  export function evaluate(code: string, autoplay?: boolean): Promise<unknown>;
  export function evalScope(
    ...scopes: Record<string, unknown>[]
  ): Promise<unknown>;
  export function signal(fn: (t: number) => unknown): unknown;
  export function hush(): void;
  export function samples(
    source: string | Record<string, string | string[] | Record<string, string>>,
    baseUrl?: string
  ): Promise<unknown>;
  export function getAudioContext(): AudioContext;
  export function setAudioContext(ctx: BaseAudioContext): void;
  export function getSuperdoughAudioController(): SuperdoughAudioControllerLike;
  export function setSuperdoughAudioController(
    controller: SuperdoughAudioControllerLike
  ): SuperdoughAudioControllerLike;
  export function setMaxPolyphony(max: number): void;
  export function resetGlobalEffects(): void;
  export function getAnalyzerData(
    type?: "time" | "frequency",
    id?: number | string
  ): Float32Array | undefined;
  export function getAnalyserById(
    id: number | string,
    fftSize?: number,
    smoothingTimeConstant?: number
  ): AnalyserNode;
  export const analysers: Record<string | number, AnalyserNode | undefined>;
  export function registerSound(
    key: string,
    onTrigger: (
      t: number,
      value: Record<string, unknown>,
      onended: () => void
    ) => { node: AudioNode; stop: (endTime: number) => void },
    data?: Record<string, unknown>
  ): void;
}
