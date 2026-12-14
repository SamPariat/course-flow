import "./styles/base.css";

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
