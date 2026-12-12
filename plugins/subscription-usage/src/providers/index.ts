import type { Provider } from "../provider";
import { claude } from "./claude";
import { codex } from "./codex";

export const PROVIDERS: readonly Provider[] = [claude, codex];
