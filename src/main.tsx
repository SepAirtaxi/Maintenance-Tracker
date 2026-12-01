import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";

// Classic scrollbar width as a CSS variable (`--scrollbar-w`), so scroll boxes
// that reserve a scrollbar lane can give it back out of their padding (see
// ui/dialog.tsx). The page always reserves its own lane (index.css), so this
// reads the true width whether or not the page currently scrolls — and 0 on
// systems whose scrollbars float over the content. Read again once the page
// has loaded (an early read can come before the first layout) and on resize,
// since browser zoom changes it.
function trackScrollbarWidth() {
  const root = document.documentElement;
  const set = () =>
    root.style.setProperty(
      "--scrollbar-w",
      `${Math.max(0, window.innerWidth - root.clientWidth)}px`,
    );
  set();
  window.addEventListener("load", set);
  window.addEventListener("resize", set);
}
trackScrollbarWidth();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
