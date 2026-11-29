import css from "./Dashboard.sass?inline"
import {Lifecycle} from "@opendaw/lib-std"
import {createElement} from "@opendaw/lib-jsx"
import {StudioService} from "@/service/StudioService.ts"
import {Html} from "@opendaw/lib-dom"
import {Resources} from "@/ui/dashboard/Resources"
import {ActionButtons} from "@/ui/dashboard/ActionButtons"
import {Backup} from "@/ui/dashboard/Backup"

const className = Html.adoptStyleSheet(css, "Dashboard")

type Construct = {
    lifecycle: Lifecycle
    service: StudioService
}

export const Dashboard = ({lifecycle, service}: Construct) => (
    <div className={className}>
        <div className="intro">
            <header className="hero">
                <h1>SK-Music-Studio</h1>
                <div className="tagline">Create Music Online</div>
            </header>
            <ActionButtons lifecycle={lifecycle} service={service}/>
            <div style="max-width:720px;margin:24px auto 0;text-align:left;line-height:1.55;opacity:0.92">
                <h3 style="margin:0 0 8px">Quick Start</h3>
                <ol style="margin:0;padding-left:20px">
                    <li><b>New Project</b> — start empty, or open a Demo below to learn from a finished song.</li>
                    <li><b>Your song</b> — drag an MP3 or WAV file onto the timeline, or use the menu: Import → Audio Files.</li>
                    <li><b>Beats and loops</b> — open Samples on the left, expand openDAW → Loops, and drag drums, bass and hats onto the timeline.</li>
                    <li><b>Your own notes</b> — Add instrument, pick one (try Nano), double-click its empty track to open the piano roll, then double-click the grid to place notes.</li>
                    <li><b>Split a song into stems</b> — select your audio clip and run Neural Demux (vocals / drums / bass / other). The first run downloads a ~300 MB model, once only.</li>
                    <li><b>Save and export</b> — menu → Save Bundle File to Disk keeps your project; menu → Export → Mixdown renders a WAV you can share.</li>
                </ol>
            </div>
        </div>
        <div className="main">
            <div className="panel">
                <Resources lifecycle={lifecycle} service={service}/>
            </div>
            <div className="rail">
                <Backup service={service}/>
            </div>
        </div>
    </div>
)