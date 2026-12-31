import {Option, Procedure, unitValue} from "@opendaw/lib-std"
import {SessionRun} from "./Tensor"

export interface ModelDescriptor {
    readonly url: string
    // When present, the model is hosted as sequential part files (each under
    // the host's per-file size limit) and downloaded part by part, then
    // concatenated; `url` is the first part. SHA-256 covers the whole file.
    readonly parts?: ReadonlyArray<string>
    readonly sha256: string
    readonly bytes: number
    readonly version: string
}

export type ExecutionProvider = "webgpu" | "wasm"

export interface TaskEnvironment {
    readonly session: SessionRun
    readonly progress: Procedure<unitValue>
    readonly signal: Option<AbortSignal>
    readonly inputNames: ReadonlyArray<string>
    readonly outputNames: ReadonlyArray<string>
}

export interface TaskDefinition<I, O> {
    readonly key: string
    readonly model: ModelDescriptor
    readonly executionProviders: ReadonlyArray<ExecutionProvider>
    readonly run: (input: I, env: TaskEnvironment) => Promise<O>
}

export const defineTask = <I, O>(definition: TaskDefinition<I, O>): TaskDefinition<I, O> => definition
