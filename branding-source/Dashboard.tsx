import css from "./Dashboard.sass?inline"
import {Lifecycle} from "@opendaw/lib-std"
import {createElement} from "@opendaw/lib-jsx"
import {StudioService} from "@/service/StudioService.ts"
import {Html} from "@opendaw/lib-dom"
import {Resources} from "@/ui/dashboard/Resources"
import {ActionButtons} from "@/ui/dashboard/ActionButtons"
import {Backup} from "@/ui/dashboard/Backup"
import {StemPreload} from "@/ui/dashboard/StemPreload"

const className = Html.adoptStyleSheet(css, "Dashboard")

type Construct = {
    lifecycle: Lifecycle
    service: StudioService
}

const linkStyle = "display:inline-block;padding:10px 16px;margin:0 8px 8px 0;border-radius:8px;border:1px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.06);color:inherit;text-decoration:none;min-height:44px"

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
                    <li><b>Start a song</b> — press <b>New Project</b>, or use the Song Template below: it opens with Vocals, Beat and Bass tracks ready, and a full vocal chain already loaded.</li>
                    <li><b>Your song</b> — drag an MP3 or WAV file onto the timeline, or use the menu: Import → Audio Files.</li>
                    <li><b>Beats and loops</b> — open Samples on the left, expand openDAW → Loops, and drag drums, bass and hats onto the timeline.</li>
                    <li><b>Your own notes</b> — Add instrument, pick one (try Nano), double-click its empty track to open the piano roll, then double-click the grid to place notes.</li>
                    <li><b>Ready-made sounds</b> — download the preset files below, then in the studio: menu → Import → Preset Bundle. They appear in the + effect list: SK Vocal Chain for voices, SK Mastering Chain for the final polish, SK Autotune for pitch correction.</li>
                    <li><b>Split a song into stems</b> — select your audio clip and run Neural Demux (vocals / drums / bass / other). The first run downloads a ~300 MB model, once only — or prepare it now with the button below.</li>
                    <li><b>Back up your work</b> — projects live in this browser. Keep them safe: menu → Save Bundle File to Disk saves one project as a file, and the Backup &amp; Sync panel (right) copies everything to Dropbox or Google Drive.</li>
                    <li><b>Save and export</b> — menu → Save Bundle File to Disk keeps your project; menu → Export → Mixdown renders a WAV you can share.</li>
                </ol>
                <h3 style="margin:20px 0 8px">Song Template, Presets &amp; Extras</h3>
                <div>
                    <a style={linkStyle} href="/files/song-template.odb" download>Song Template (.odb)</a>
                    <a style={linkStyle} href="/files/sk-vocal-chain.opb" download>SK Vocal Chain (.opb)</a>
                    <a style={linkStyle} href="/files/sk-mastering-chain.opb" download>SK Mastering Chain (.opb)</a>
                    <a style={linkStyle} href="/files/sk-autotune.opb" download>SK Autotune (.opb)</a>
                    <a style={linkStyle} href="/files/TimGM6mb.sf2" download>Free Soundfont (.sf2)</a>
                </div>
                <p style="margin:4px 0 0">
                    Open the template with the studio menu: <b>Open Bundle File from Disk</b>.
                    Import presets with <b>Import → Preset Bundle</b>, and the soundfont with <b>Import → Soundfont Files</b> (a full band of instruments for the Soundfont device).
                </p>
                <div>
                    <a style={linkStyle} href="/helper/" target="_blank" rel="noopener">Chord &amp; Melody Helper</a>
                    <a style={linkStyle} href="/songs/" target="_blank" rel="noopener">Published Songs</a>
                </div>
                <StemPreload lifecycle={lifecycle}/>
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
