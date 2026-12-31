import css from "./LatencyWarning.sass?inline"
import {Exec} from "@opendaw/lib-std"
import {createElement} from "@opendaw/lib-jsx"
import {Html} from "@opendaw/lib-dom"
import {Colors, IconSymbol} from "@opendaw/studio-enums"
import {Icon} from "@/ui/components/Icon"

const className = Html.adoptStyleSheet(css, "LatencyWarning")

type Construct = {
    message: string
    href: string
    label: string
    dismiss: Exec
}

// Renders as an inline chip inside the footer item (the anchor's parent appends
// it). It used to be a fixed-position box floating above the footer, which covered
// the Browser panel's "Volume:" row (and the bottom row of whatever panel sat
// above the footer item) while shown. Inline in the 20px footer it overlaps nothing.
export const LatencyWarning = ({message, href, label, dismiss}: Construct) => {
    return (
        <div className={className} style={{backgroundColor: Colors.black.toString()}}>
            <Icon symbol={IconSymbol.Warning}/>
            <span>{message}</span>
            <span onclick={dismiss}>
                <a href={href} target="manuals">{label}</a>
            </span>
            <div className="close" onclick={dismiss}>✕</div>
        </div>
    )
}
