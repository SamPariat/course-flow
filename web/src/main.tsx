import "@fontsource-variable/figtree";
import "@fontsource/young-serif";
import "./styles/index.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

const rootElement: HTMLElement | null = document.getElementById("root");
if (rootElement === null) {
  throw new Error("Missing #root element");
}

createRoot(rootElement).render(
  <StrictMode>
    <div />
  </StrictMode>,
);
