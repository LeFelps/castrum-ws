import * as React from "react";
import { Disc3, Volume2 } from "lucide-react";
import { castrumApi, isElectronRuntime, type AppInfo } from "@/bridge/castrum-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Knob } from "@/components/Knob";

export function App() {
  const [appInfo, setAppInfo] = React.useState<AppInfo | null>(null);
  const [audioState, setAudioState] = React.useState<string>("idle");
  const [testGain, setTestGain] = React.useState(0.75);

  React.useEffect(() => {
    void castrumApi.getAppInfo().then(setAppInfo);
  }, []);

  const handleTestAudio = async () => {
    const AudioCtx = window.AudioContext;
    const ctx = new AudioCtx();
    await ctx.resume();
    setAudioState(ctx.state);
    await ctx.close();
  };

  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 p-8 studio-grain">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
          <Disc3 className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Castrum WS</h1>
          <p className="text-xs text-muted-foreground">
            Standalone Strudel Music Workstation
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Badge variant="secondary">
          Runtime: {isElectronRuntime() ? "Electron Desktop" : "Web Preview"}
        </Badge>
        {appInfo && (
          <Badge variant="outline" className="font-mono text-[11px]">
            v{appInfo.version} • Electron {appInfo.electronVersion}
          </Badge>
        )}
        <Badge variant="outline" className="font-mono text-[11px]">
          WebAudio: {audioState}
        </Badge>
      </div>

      <div className="flex items-center gap-6 rounded-xl border border-border bg-card/80 px-6 py-4">
        <Knob
          label="Monitor"
          value={testGain}
          min={0}
          max={1}
          step={0.01}
          defaultValue={0.85}
          formatValue={(v) => `${Math.round(v * 100)}%`}
          onChange={setTestGain}
          docKey="masterVolume"
        />
        <Button onClick={() => void handleTestAudio()} variant="default" size="sm">
          <Volume2 className="h-4 w-4" />
          Verify WebAudio
        </Button>
      </div>
    </div>
  );
}
