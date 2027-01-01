import type { Provider } from "../provider";
import { claude } from "./claude";
import { codex } from "./codex";
import { gemini } from "./gemini";

export const PROVIDERS: readonly Provider[] = [claude, codex, gemini];
