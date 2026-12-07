/**
 * React Application Entry Point (DOM Root Mount & Global Styles Injection)
 */

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { GlobalStyles } from "./styles.jsx";

// Mounts the root React component tree inside StrictMode alongside global CSS styles
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <>
      <GlobalStyles />
      <App />
    </>
  </React.StrictMode>,
);
