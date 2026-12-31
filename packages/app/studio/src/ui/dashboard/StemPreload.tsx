import {createElement} from "@opendaw/lib-jsx"
import {Events} from "@opendaw/lib-dom"
import {Lifecycle} from "@opendaw/lib-std"
import {ensureInference} from "@/service/InferenceLoader"

type Construct = {
    lifecycle: Lifecycle
}

// Downloads the stem-separation model in the background (one time, ~300 MB) so the
// first real Neural Demux run starts instantly. The model is cached in the
// browser (OPFS) by the inference ModelStore, exactly as a normal demux would.
// Wired onConnect (not onInit): the button only exists in the parent once the
// whole subtree is connected, so an onInit lookup finds nothing to subscribe to.
export const StemPreload = ({lifecycle}: Construct) => (
    <div style="margin-top:14px" onConnect={element => {
        const button = element.querySelector("button")
        const status = element.querySelector("span")
        if (!button || !status) {return}
        let busy = false
        const setText = (text: string) => { status.textContent = text }
        const check = async () => {
            try {
                const Inference = await ensureInference()
                if (await Inference.isCached("stem-separation")) {
                    setText("Ready — the stem splitter model is already downloaded.")
                    button.style.display = "none"
                }
            } catch { /* inference unavailable: keep the button as the entry point */ }
        }
        check().catch(() => {})
        lifecycle.own(Events.subscribe(button, "click", async () => {
            if (busy) {return}
            busy = true
            try {
                const Inference = await ensureInference()
                if (await Inference.isCached("stem-separation")) {
                    setText("Ready — the stem splitter model is already downloaded.")
                    button.style.display = "none"
                    return
                }
                setText("Downloading… 0%")
                await Inference.preload("stem-separation", {
                    progress: value => setText(`Downloading… ${Math.round(value * 100)}%`)
                })
                setText("Ready — stem splits will now start instantly.")
                button.style.display = "none"
            } catch (error) {
                console.warn(error)
                setText("Download failed — check your connection and press the button to try again.")
            } finally {
                busy = false
            }
        }))
    }}>
        <button type="button"
                style="padding:10px 16px;border-radius:8px;border:1px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.06);color:inherit;cursor:pointer;font:inherit;min-height:44px">
            Prepare Stem Splitter (one-time ~300 MB)
        </button>
        <span style="margin-left:10px;opacity:0.85"></span>
    </div>
)
