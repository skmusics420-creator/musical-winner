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
export const StemPreload = ({lifecycle}: Construct) => (
    <div style="margin-top:14px">
        <button type="button"
                style="padding:10px 16px;border-radius:8px;border:1px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.06);color:inherit;cursor:pointer;font:inherit;min-height:44px">
            Prepare Stem Splitter (one-time ~300 MB)
        </button>
        <span style="margin-left:10px;opacity:0.85" onInit={element => {
            const button = element.parentElement?.querySelector("button")
            if (!button) {return}
            let busy = false
            const setText = (text: string) => { element.textContent = text }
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
        }}/>
    </div>
)
