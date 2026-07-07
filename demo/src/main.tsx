import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AvatarEditor } from "@retro-antlitz-kartei/react-editor";
import { configFromSeed, encodeConfig, type AvatarConfig } from "@retro-antlitz-kartei/generator";
import { aiAvailability } from "./ai.js";
import { MagicModal } from "./MagicModal.js";

const REPO = "https://github.com/DracoBlue/retro-antlitz-kartei";

function App(): React.ReactElement {
  const [config, setConfig] = useState<AvatarConfig>(() => configFromSeed("Ada Lovelace"));
  const [aiOk, setAiOk] = useState(false);
  const [magicOpen, setMagicOpen] = useState(false);

  useEffect(() => {
    aiAvailability()
      .then((a) => setAiOk(a !== "unavailable"))
      .catch(() => setAiOk(false));
  }, []);

  return (
    <>
      <AvatarEditor
        value={config}
        onChange={setConfig}
        defaultLayout="kompakt"
        showLayoutPicker={false}
        onMagic={aiOk ? () => setMagicOpen(true) : undefined}
        style={{ paddingBottom: 40 }}
      />
      {magicOpen && (
        <MagicModal
          onConfig={(cfg) => setConfig({ ...cfg, view: config.view })}
          onClose={() => setMagicOpen(false)}
        />
      )}
      <footer
        style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          padding: "6px 10px",
          font: "11px ui-monospace, monospace",
          color: "#ffffff99",
          background: "#00000055",
          textAlign: "center",
        }}
      >
        <a
          href={`./scene.html?left=${encodeURIComponent(encodeConfig(config))}`}
          style={{ color: "#7df9ff", marginRight: "12px" }}
          title="open the scene studio with this avatar as the left character"
        >
          🎬 open in scene studio
        </a>
        <a href={REPO} target="_blank" rel="noreferrer" style={{ color: "#fff" }}>
          @retro-antlitz-kartei
        </a>
      </footer>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
