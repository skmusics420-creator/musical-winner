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
                    <li><b>Talk to the studio</b> — press <b>AI Operator</b> in the top bar, tap <b>Mic</b>, and just talk: “add reverb to Vocals”. Or press <b>Call</b> and talk hands-free — it does the work and answers out loud.</li>
                    <li><b>Your song</b> — drag an MP3 or WAV file onto the timeline, or use the menu: Import → Audio Files.</li>
                    <li><b>Beats and loops</b> — open Samples on the left, expand openDAW → Loops, and drag drums, bass and hats onto the timeline.</li>
                    <li><b>Your own notes</b> — Add instrument, pick one (try Nano), double-click its empty track to open the piano roll, then double-click the grid to place notes.</li>
                    <li><b>Ready-made sounds</b> — download the preset files below, then in the studio: menu → Import → Preset Bundle. They appear in the + effect list: SK Vocal Chain for voices, SK Radio Vocal for a bright radio sound, SK Podcast Voice for spoken word, SK Lo-Fi Chain for a warm worn-out sound, SK Mastering Chain for the final polish, SK Autotune for pitch correction.</li>
                    <li><b>Split a song into stems</b> — select your audio clip and run Neural Demux (vocals / drums / bass / other). The first run downloads a ~300 MB model, once only — or prepare it now with the button below.</li>
                    <li><b>Back up your work</b> — projects live in this browser. Keep them safe: press <b>Cloud</b> in the top bar to save projects to your own cloud account and open them on any computer; menu → Save Bundle File to Disk saves one project as a file; and the Backup &amp; Sync panel (right) copies everything to Dropbox or Google Drive.</li>
                    <li><b>Save and export</b> — menu → Save Bundle File to Disk keeps your project; menu → Export → Mixdown renders a WAV you can share. For Spotify and YouTube, aim for about −14 LUFS overall loudness — the Maximizer in SK Mastering Chain helps you get there without clipping.</li>
                </ol>
                <h3 style="margin:20px 0 8px">Start Here</h3>
                <div>
                    <a style={linkStyle} href="/files/song-template.odb" download>Song Template (.odb)</a>
                    <a style={linkStyle} href="/files/beat-template.odb" download>Beat Template (.odb)</a>
                </div>
                <p style="margin:4px 0 0">
                    Open a template with the studio menu: <b>Open Bundle File from Disk</b> — or just ask the AI Operator: “open the song template”.
                    The Song Template opens with Vocals (full vocal chain loaded), Beat and Bass tracks. The Beat Template opens with a synth, a bass and a loops track.
                </p>
                <h3 style="margin:20px 0 8px">Templates</h3>
                <div>
                    <a style={linkStyle} href="/files/afrobeats-template.odb" download>Afrobeats Template (.odb)</a>
                    <a style={linkStyle} href="/files/trap-template.odb" download>Trap Template (.odb)</a>
                    <a style={linkStyle} href="/files/drill-template.odb" download>Drill Template (.odb)</a>
                    <a style={linkStyle} href="/files/amapiano-template.odb" download>Amapiano Template (.odb)</a>
                </div>
                <p style="margin:4px 0 0">
                    One per genre, each at its own tempo with the right tracks ready — vocals, beat, bass, keys and percussion.
                </p>
                <h3 style="margin:20px 0 8px">Presets</h3>
                <div>
                    <a style={linkStyle} href="/files/sk-vocal-chain.opb" download>SK Vocal Chain (.opb)</a>
                    <a style={linkStyle} href="/files/sk-radio-vocal.opb" download>SK Radio Vocal (.opb)</a>
                    <a style={linkStyle} href="/files/sk-podcast-voice.opb" download>SK Podcast Voice (.opb)</a>
                    <a style={linkStyle} href="/files/sk-lofi-chain.opb" download>SK Lo-Fi Chain (.opb)</a>
                    <a style={linkStyle} href="/files/sk-mastering-chain.opb" download>SK Mastering Chain (.opb)</a>
                    <a style={linkStyle} href="/files/sk-autotune.opb" download>SK Autotune (.opb)</a>
                    <a style={linkStyle} href="/files/sk-afrobeats-vocal.opb" download>SK Afrobeats Vocal (.opb)</a>
                    <a style={linkStyle} href="/files/sk-trap-chain.opb" download>SK Trap Chain (.opb)</a>
                    <a style={linkStyle} href="/files/sk-drill-chain.opb" download>SK Drill Chain (.opb)</a>
                    <a style={linkStyle} href="/files/sk-amapiano-chain.opb" download>SK Amapiano Chain (.opb)</a>
                </div>
                <p style="margin:4px 0 0">
                    Import with <b>Import → Preset Bundle</b> — or ask the AI Operator: “apply SK Vocal Chain to Vocals”.
                </p>
                <h3 style="margin:20px 0 8px">Genre Packs</h3>
                <p style="margin:4px 0 0">
                    Each pack is a template (above), a ready chain preset (above) and a drum kit (below) in one style:
                </p>
                <ul style="margin:6px 0 0;padding-left:20px">
                    <li><b>Afrobeats</b> — soft kick, rimshot, congas and a busy shaker, with a warm vocal chain. <a href="/files/sk-afrobeats-kit.zip" download>Drum kit (.zip)</a></li>
                    <li><b>Trap</b> — booming 808, crisp snare, fast hats and a snap, with a loud polished chain. <a href="/files/sk-trap-kit.zip" download>Drum kit (.zip)</a></li>
                    <li><b>Drill</b> — sliding 808, hard kick and a dark snare, with a gritty chain. <a href="/files/sk-drill-kit.zip" download>Drum kit (.zip)</a></li>
                    <li><b>Amapiano</b> — the log drum, soft kick and shaker, with a spacious echo chain. <a href="/files/sk-amapiano-kit.zip" download>Drum kit (.zip)</a></li>
                </ul>
                <h3 style="margin:20px 0 8px">Beats &amp; Drums</h3>
                <div>
                    <a style={linkStyle} href="/files/sk-drum-pack.zip" download>Drum Pack (.zip)</a>
                </div>
                <p style="margin:4px 0 0">
                    The Drum Pack is a zip of one-shot WAVs (kicks, snares, claps, hats, shaker) — unzip it, then drag the sounds onto a track or into the Nano sampler.
                    Ready beats live in the studio too: ask the AI Operator to <b>“load beat drum loop”</b> or <b>“load beat bass line”</b> and it lands on a track.
                    To add your own beats, put the audio file in <b>/files/beats/</b> and add one line with its name to that folder's <b>index.json</b>.
                </p>
                <h3 style="margin:20px 0 8px">Sounds</h3>
                <div>
                    <a style={linkStyle} href="/files/TimGM6mb.sf2" download>TimGM6mb Soundfont (.sf2)</a>
                    <a style={linkStyle} href="/files/GeneralUser-GS.sf2" download>GeneralUser GS Soundfont (.sf2)</a>
                </div>
                <p style="margin:4px 0 0">
                    Import with <b>Import → Soundfont Files</b> — a full band of instruments for the Soundfont device.
                    TimGM6mb is freeware by Tim Brechbill. GeneralUser GS is by S. Christian Collins, free for any music including commercial use (GeneralUser GS License v2.0).
                </p>
                <h3 style="margin:20px 0 8px">Tools</h3>
                <div>
                    <a style={linkStyle} href="/helper/" target="_blank" rel="noopener">Chord &amp; Melody Helper</a>
                    <a style={linkStyle} href="/master-check/" target="_blank" rel="noopener">Master Checker</a>
                    <a style={linkStyle} href="/chopper/" target="_blank" rel="noopener">Sample Chopper</a>
                    <a style={linkStyle} href="/songs/" target="_blank" rel="noopener">Published Songs</a>
                </div>
                <p style="margin:4px 0 0">
                    The Master Checker measures your exported song's loudness for Spotify, YouTube and Apple Music.
                    The Sample Chopper cuts a loop into slices you can rearrange in the studio.
                </p>
                <StemPreload lifecycle={lifecycle}/>
                <details style="margin:18px 0 0">
                    <summary style="cursor:pointer;font-weight:600;min-height:32px">Recording vocals — quick guide</summary>
                    <ul style="margin:8px 0 0;padding-left:20px">
                        <li>Pick a quiet room and close windows — soft furniture and curtains soak up echo.</li>
                        <li>Keep the mic about a hand-span (15–20 cm) from your mouth, slightly off to the side to soften hard "p" sounds.</li>
                        <li>Set the input gain so your loudest lines peak below the red — leave headroom, you can turn it up later.</li>
                        <li>Record dry (no effects while recording) and add EQ, compression and reverb afterwards, so you can change your mind.</li>
                        <li>Save a bundle backup of the project before and after a good session (menu → Save Bundle File to Disk).</li>
                    </ul>
                </details>
                <details style="margin:10px 0 0">
                    <summary style="cursor:pointer;font-weight:600;min-height:32px">Keyboard shortcuts</summary>
                    <ul style="margin:8px 0 0;padding-left:20px">
                        <li><b>Space</b> — play / pause · <b>.</b> — stop · <b>←</b> / <b>→</b> — move the playhead</li>
                        <li><b>R</b> — record (with count-in) · <b>Shift + R</b> — record without count-in</li>
                        <li><b>Ctrl + S</b> — save project · <b>Ctrl + Shift + S</b> — save as · <b>Ctrl + O</b> — open project</li>
                        <li><b>Ctrl + Z</b> — undo · <b>Ctrl + Shift + Z</b> — redo</li>
                        <li><b>Ctrl + A</b> — select all · <b>Delete</b> — delete selection · <b>M</b> — mute selected · <b>Ctrl + Shift + L</b> — loop selection</li>
                    </ul>
                </details>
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
