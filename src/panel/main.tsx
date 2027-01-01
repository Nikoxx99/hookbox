import { render } from "preact";
import { App } from "./app.tsx";

const root = document.getElementById("app") as HTMLElement;
render(<App trial={root.dataset.mode === "try"} />, root);
