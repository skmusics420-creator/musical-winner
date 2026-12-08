import {isDefined, Option, UUID} from "@opendaw/lib-std"
import {IndexedBox} from "@opendaw/lib-box"
import {Harmony} from "@opendaw/lib-dsp"
import {AudioContentFactory, EffectFactories, PresetBundle, ProjectBundle, StudioPreferences} from "@opendaw/studio-core"
import {
    AudioUnitBoxAdapter,
    InstrumentFactories,
    PresetDecoder,
    PresetHeader,
    Sample,
    TrackType
} from "@opendaw/studio-adapters"
import {AudioFileBox, AudioUnitBox} from "@opendaw/studio-boxes"
import {AudioUnitType} from "@opendaw/studio-enums"
import {StudioService} from "@/service/StudioService"
import {NeuralDemux} from "@/service/NeuralDemux.tsx"
import {SpotlightCreate} from "@/ui/spotlight/SpotlightCreate"

// The AI Operator command engine: plain-language instructions in, real studio
// actions out. Everything runs locally in the browser through the app's own
// service layer — no external API, no key. Anything that cannot be executed
// safely is answered with precise click-by-click guidance instead, and the
// reply always says what really happened.

type Unit = {
    readonly adapter: AudioUnitBoxAdapter
    readonly label: string
    readonly isOutput: boolean
}

const NOTE_ROOTS: Readonly<Record<string, number>> = {
    "c": 0, "c#": 1, "db": 1, "d": 2, "d#": 3, "eb": 3, "e": 4, "f": 5,
    "f#": 6, "gb": 6, "g": 7, "g#": 8, "ab": 8, "a": 9, "a#": 10, "bb": 10, "b": 11
}
const ROOT_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

type EffectAlias = {readonly patterns: ReadonlyArray<string>, readonly key: keyof typeof EffectFactories.AudioNamed, readonly name: string}
const EFFECTS: ReadonlyArray<EffectAlias> = [
    {patterns: ["free reverb", "reverb"], key: "Reverb", name: "Free Reverb"},
    {patterns: ["dattorro"], key: "DattorroReverb", name: "Dattorro Reverb"},
    {patterns: ["eq", "equalizer", "equaliser"], key: "Revamp", name: "Revamp (EQ)"},
    {patterns: ["compressor", "compression", "comp"], key: "Compressor", name: "Compressor"},
    {patterns: ["delay", "echo"], key: "Delay", name: "Delay"},
    {patterns: ["autotune", "auto-tune", "auto tune", "pitch correction", "tune my voice", "tune the vocal"], key: "Autotune", name: "Autotune"},
    {patterns: ["limiter", "maximizer", "maximiser"], key: "Maximizer", name: "Maximizer (limiter)"},
    {patterns: ["gate", "noise gate"], key: "Gate", name: "Gate"},
    {patterns: ["bitcrush", "bit crush", "crusher"], key: "Crusher", name: "Crusher"},
    {patterns: ["saturation", "distortion", "waveshaper"], key: "Waveshaper", name: "Waveshaper"},
    {patterns: ["stereo tool", "stereo widener", "widener"], key: "StereoTool", name: "Stereo Tool"},
    {patterns: ["vocoder"], key: "Vocoder", name: "Vocoder"},
    {patterns: ["convolution", "convolver"], key: "Convolver", name: "Convolver"}
]

type PresetAlias = {readonly patterns: ReadonlyArray<string>, readonly file: string, readonly name: string}
const PRESETS: ReadonlyArray<PresetAlias> = [
    {patterns: ["radio vocal"], file: "sk-radio-vocal.opb", name: "SK Radio Vocal"},
    {patterns: ["podcast"], file: "sk-podcast-voice.opb", name: "SK Podcast Voice"},
    {patterns: ["lo-fi", "lofi", "lo fi"], file: "sk-lofi-chain.opb", name: "SK Lo-Fi Chain"},
    {patterns: ["mastering"], file: "sk-mastering-chain.opb", name: "SK Mastering Chain"},
    {patterns: ["vocal chain"], file: "sk-vocal-chain.opb", name: "SK Vocal Chain"},
    {patterns: ["autotune"], file: "sk-autotune.opb", name: "SK Autotune"},
    {patterns: ["afrobeats"], file: "sk-afrobeats-vocal.opb", name: "SK Afrobeats Vocal"},
    {patterns: ["trap"], file: "sk-trap-chain.opb", name: "SK Trap Chain"},
    {patterns: ["drill"], file: "sk-drill-chain.opb", name: "SK Drill Chain"},
    {patterns: ["amapiano"], file: "sk-amapiano-chain.opb", name: "SK Amapiano Chain"}
]

const GENRE_TEMPLATES: ReadonlyArray<{pattern: string, file: string, name: string}> = [
    {pattern: "afrobeats", file: "afrobeats-template.odb", name: "Afrobeats Template"},
    {pattern: "trap", file: "trap-template.odb", name: "Trap Template"},
    {pattern: "drill", file: "drill-template.odb", name: "Drill Template"},
    {pattern: "amapiano", file: "amapiano-template.odb", name: "Amapiano Template"}
]

const INSTRUMENTS: ReadonlyArray<{readonly pattern: string, readonly key: keyof typeof InstrumentFactories.Named}> = [
    {pattern: "nano", key: "Nano"},
    {pattern: "soundfont", key: "Soundfont"},
    {pattern: "vaporisateur", key: "Vaporisateur"},
    {pattern: "apparat", key: "Apparat"},
    {pattern: "playfield", key: "Playfield"},
    {pattern: "tubular", key: "Tubular"},
    {pattern: "korpus", key: "Korpus"},
    {pattern: "neon", key: "Neon"},
    {pattern: "cubed", key: "Cubed"}
]

export const OPERATOR_EXAMPLES = "set tempo to 120 · add reverb to Vocals · split this song into stems · how do I record?"

export const OPERATOR_HELP = [
    "Here's what I can do — just type it plainly:",
    "• Play, stop, record — start and stop the music",
    "• Set tempo to 120 — any BPM; also 'set key to A minor'",
    "• Add audio track / add instrument track — a fresh track (try 'add Nano')",
    "• Add reverb to Vocals — also EQ, compressor, delay, autotune, limiter and more, on any track you name",
    "• Apply SK Vocal Chain to Vocals — or SK Radio Vocal, SK Podcast Voice, SK Lo-Fi Chain, SK Mastering Chain, SK Autotune, and the genre chains (SK Afrobeats Vocal, SK Trap Chain, SK Drill Chain, SK Amapiano Chain)",
    "• Mute Vocals / solo the Beat / unmute all in words like 'mute the drums track'",
    "• Set Vocals volume to -6 dB, or 'pan the Beat left'",
    "• Rename Beat to Drums",
    "• Open the song template / open the beat template / new project — genre templates too: open the afrobeats template (or trap, drill, amapiano)",
    "• Set up a recording session — template, vocal chain and tempo in one go",
    "• Set up a beat session — the beat template, ready to build on",
    "• Master my song — the mastering chain, then export guidance",
    "• Load beat drum loop — puts a ready beat from the library on a track",
    "• Split this song into stems — starts Neural Demux",
    "• Export the song / save the project / save a bundle",
    "• Show the mixer / show the piano roll / show the timeline",
    "• List tracks — see what's in the project",
    "• Ask me things: 'how do I record?', 'where is the autotune?', 'what is a stem?'"
].join("\n")

const normalize = (text: string): string => text.toLowerCase().replace(/[?!.,;:'"]/g, " ").replace(/\s+/g, " ").trim()

const cleanName = (text: string): string => text
    .replace(/\b(the|a|an|track|channel|my|please|on|to|for)\b/g, " ")
    .replace(/\s+/g, " ").trim()

const units = (service: StudioService): ReadonlyArray<Unit> =>
    service.project.rootBoxAdapter.audioUnits.adapters().map(adapter => ({
        adapter,
        label: adapter.label,
        isOutput: adapter.type === AudioUnitType.Output
    }))

const tracks = (service: StudioService): ReadonlyArray<Unit> => units(service).filter(unit => !unit.isOutput)

const findUnit = (service: StudioService, query: string): Option<Unit> => {
    const q = cleanName(normalize(query))
    if (q.length === 0) {return Option.None}
    const all = units(service)
    if (/\b(master|output|main bus|stereo out)\b/.test(q)) {
        const output = all.find(unit => unit.isOutput)
        return isDefined(output) ? Option.wrap(output) : Option.None
    }
    const pool = tracks(service)
    const exact = pool.find(unit => normalize(unit.label) === q)
    if (isDefined(exact)) {return Option.wrap(exact)}
    const partial = pool.find(unit => normalize(unit.label).includes(q) || q.includes(normalize(unit.label)))
    if (isDefined(partial)) {return Option.wrap(partial)}
    const tokens = q.split(" ")
    const scored = pool
        .map(unit => ({unit, score: tokens.filter(token => normalize(unit.label).includes(token)).length}))
        .filter(entry => entry.score > 0)
        .sort((a, b) => b.score - a.score)
    return scored.length > 0 ? Option.wrap(scored[0].unit) : Option.None
}

const selectedUnit = (service: StudioService): Option<Unit> => {
    const {project} = service
    return project.userEditingManager.audioUnit.get()
        .flatMap(vertex => vertex.box instanceof AudioUnitBox ? Option.wrap(vertex.box) : Option.None)
        .flatMap(box => {
            const found = units(service).find(unit => unit.adapter.box === box)
            return isDefined(found) ? Option.wrap(found) : Option.None
        })
}

const resolveTarget = (service: StudioService, query: Option<string>): {unit?: Unit, error?: string} => {
    if (query.nonEmpty()) {
        const found = findUnit(service, query.unwrap())
        if (found.isEmpty()) {
            const names = tracks(service).map(unit => `'${unit.label}'`).join(", ")
            return {error: `I couldn't find a track called '${query.unwrap()}'. Your tracks: ${names || "none yet"}.`}
        }
        return {unit: found.unwrap()}
    }
    const selected = selectedUnit(service)
    if (selected.nonEmpty()) {return {unit: selected.unwrap()}}
    const all = tracks(service)
    if (all.length === 1) {return {unit: all[0]}}
    if (all.length === 0) {return {error: "There are no tracks yet. Say 'add audio track' or 'open the song template' first."}}
    const names = all.map(unit => `'${unit.label}'`).join(", ")
    return {error: `Which track? Name one: ${names}. Or click a track first, then tell me again.`}
}

const effectCount = (unit: Unit): number => IndexedBox.collectIndexedBoxes(unit.adapter.box.audioEffects).length

const effectNames = (unit: Unit): ReadonlyArray<string> => unit.adapter.audioEffects
    .mapOr(collection => collection.adapters().map(adapter => adapter.labelField.getValue()), [])

const needProject = (service: StudioService): Option<string> => service.hasProfile
    ? Option.None
    : Option.wrap("No project is open yet. Say 'open the song template' or 'new project' and I'll start one for you.")

// Opening a project through the operator must not pop the welcome-tour dialog over the
// panel (it traps keyboard focus and blocks typing). The tour checks this setting when
// the profile changes, so restoring it right after the change is safe.
const withoutTourOffer = async (action: () => void | Promise<void>): Promise<void> => {
    const visibility = StudioPreferences.settings.visibility
    const before = visibility["offer-studio-tour"]
    visibility["offer-studio-tour"] = false
    try {await action()} finally {visibility["offer-studio-tour"] = before}
}

const openBundle = async (service: StudioService, path: string, label: string): Promise<string> => {
    if (!await service.projectProfileService.approveLosingChanges()) {
        return "Cancelled — your current project stays open, nothing was changed."
    }
    const response = await fetch(path)
    if (!response.ok) {return `I couldn't download the ${label} (the file didn't answer). Check your connection and try again.`}
    const buffer = await response.arrayBuffer()
    const exclude = service.projectProfileService.getValue().map(profile => profile.uuid).unwrapOrUndefined()
    const profile = await ProjectBundle.decode(service, buffer, exclude)
    await withoutTourOffer(() => service.projectProfileService.setValue(Option.wrap(profile)))
    const names = tracks(service).map(unit => unit.label).join(", ")
    return `${label} opened. Tracks: ${names || "none"}. Say 'play' to hear it, or 'list tracks' any time.`
}

// --- Beats -------------------------------------------------------------------
// Ready-made beats live as audio files in /files/beats/ with an index.json
// listing them ({name, file}). Loading one uses the app's real sample-import
// path — the same code the stem importer uses (SampleService.importFile →
// AudioFileBox → a not-stretched region on an audio track).

type BeatEntry = {readonly name: string, readonly file: string}

const slugify = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, "-")

const fetchBeats = async (): Promise<ReadonlyArray<BeatEntry>> => {
    try {
        const response = await fetch("/files/beats/index.json")
        if (!response.ok) {return []}
        const data = await response.json()
        return Array.isArray(data) ? data.filter(entry => isDefined(entry?.name) && isDefined(entry?.file)) : []
    } catch {return []}
}

const loadBeat = async (service: StudioService, query: string): Promise<string> => {
    const beats = await fetchBeats()
    if (beats.length === 0) {
        return "There are no beats in the beat library yet. Beats live as audio files in /files/beats/ — the dashboard's 'Beats & Drums' section explains how to add them."
    }
    const wanted = slugify(query.replace(/\.(wav|mp3)$/i, ""))
    const entry = beats.find(beat => slugify(beat.name) === wanted || slugify(beat.file.replace(/\.(wav|mp3)$/i, "")) === wanted)
        ?? beats.find(beat => slugify(beat.name).includes(wanted) || wanted.includes(slugify(beat.name)))
    if (!isDefined(entry)) {
        const names = beats.map(beat => `'${beat.name}'`).join(", ")
        return `I couldn't find a beat called '${query}'. The beat library has: ${names}. Say 'load beat' plus one of those names.`
    }
    const response = await fetch(`/files/beats/${entry.file}`)
    if (!response.ok) {return `I couldn't download the beat '${entry.name}' (the file didn't answer). Check your connection and try again.`}
    const arrayBuffer = await response.arrayBuffer()
    let sample: Sample
    try {
        sample = await service.sampleService.importFile({name: entry.name, arrayBuffer})
    } catch (error) {
        return `I couldn't load '${entry.name}' into the studio (${error instanceof Error ? error.message : String(error)}). You can drag the file onto a track by hand instead — it's in /files/beats/.`
    }
    await service.sampleManager.getAudioData(UUID.parse(sample.uuid)).catch(() => {})
    const {project} = service
    const {editing, boxGraph, api} = project
    // Prefer an existing audio track called 'Beat'; otherwise make a fresh one.
    const beatUnit = tracks(service).find(unit => normalize(unit.label) === "beat")
    let trackLabel = entry.name
    let regionUuid: Option<UUID.Bytes> = Option.None
    editing.modify(() => {
        let targetTrack
        if (isDefined(beatUnit)) {
            const candidate = beatUnit.adapter.tracks.values().at(0)
            if (isDefined(candidate) && candidate.box.type.getValue() === TrackType.Audio) {
                targetTrack = candidate.box
                trackLabel = beatUnit.label
            }
        }
        if (!isDefined(targetTrack)) {
            const product = api.createInstrument(InstrumentFactories.Tape)
            product.instrumentBox.label.setValue(entry.name)
            targetTrack = product.trackBox
            trackLabel = entry.name
        }
        const uuid = UUID.parse(sample.uuid)
        const audioFileBox = boxGraph.findBox<AudioFileBox>(uuid)
            .unwrapOrElse(() => AudioFileBox.create(boxGraph, uuid, box => {
                box.fileName.setValue(entry.name)
                box.startInSeconds.setValue(0)
                box.endInSeconds.setValue(sample.duration)
            }))
        const region = AudioContentFactory.createNotStretchedRegion({
            boxGraph, sample, audioFileBox, position: 0, targetTrack
        })
        regionUuid = Option.wrap(region.address.uuid)
    })
    const landed = regionUuid.nonEmpty() && boxGraph.findBox(regionUuid.unwrap()).nonEmpty()
    if (!landed) {return `That didn't work — the beat '${entry.name}' was imported but the clip didn't land on a track. Try dragging the file from /files/beats/ onto a track by hand.`}
    return `Done — beat '${entry.name}' is on the '${trackLabel}' track, starting at the top. Say 'play' to hear it, then add your melody and vocals around it.`
}

const presetByFile = (file: string): PresetAlias => PRESETS.find(preset => preset.file === file) as PresetAlias

const failedStep = (reply: string): boolean => reply.includes("couldn't") || reply.startsWith("Cancelled") || reply.startsWith("That didn't work")

// --- Macros: several steps, one command. Each step reports its own line; a
// failed step stops the macro and says which one failed. ----------------------

const macroRecordingSession = async (service: StudioService): Promise<string> => {
    const lines: Array<string> = []
    const opened = await openBundle(service, "/files/song-template.odb", "Song Template")
    if (failedStep(opened)) {return `Recording session stopped at step 1 (open the template): ${opened}`}
    lines.push(`Step 1 of 4 — ${opened}`)
    const chained = await applyPreset(service, presetByFile("sk-vocal-chain.opb"), Option.wrap("Vocals"))
    if (failedStep(chained)) {
        lines.push(`Step 2 of 4 — the vocal chain didn't load: ${chained}`)
        lines.push("The session stopped there. The template is open, so you can carry on by hand from step 2.")
        return lines.join("\n")
    }
    lines.push(`Step 2 of 4 — ${chained}`)
    const {project} = service
    project.editing.modify(() => project.api.setBpm(120))
    const bpm = Math.round(project.timelineBoxAdapter.box.bpm.getValue())
    lines.push(`Step 3 of 4 — tempo set to ${bpm} BPM (say 'set tempo to …' if your song is faster or slower).`)
    lines.push("Step 4 of 4 — you're ready: arm the Vocals track (the round button on the track), then say 'record'. Quiet room, mic a hand-span away, gain below the red.")
    lines.push("Your recording session is set up.")
    return lines.join("\n")
}

const macroBeatSession = async (service: StudioService): Promise<string> => {
    const opened = await openBundle(service, "/files/beat-template.odb", "Beat Template")
    if (failedStep(opened)) {return `Beat session stopped at step 1 (open the template): ${opened}`}
    const names = tracks(service).map(unit => unit.label).join(", ")
    return `${opened}\nBeat session ready — tracks: ${names}. Say 'load beat drum loop' to drop a ready beat on a track, or drag your own beat onto the Loops track. Then say 'play'.`
}

const macroMasterSong = async (service: StudioService): Promise<string> => {
    const noProject = needProject(service)
    if (noProject.nonEmpty()) {return noProject.unwrap()}
    const mastered = await applyPreset(service, presetByFile("sk-mastering-chain.opb"), Option.wrap("master"))
    if (failedStep(mastered)) {return `Mastering stopped at step 1 (the mastering chain): ${mastered}`}
    return [
        `Step 1 of 2 — ${mastered}`,
        "Step 2 of 2 — export it: say 'export the song', choose WAV, and save the file.",
        "Loudness: for Spotify and YouTube aim for about −14 LUFS overall. After exporting, drop the file into the Master Checker (dashboard, Tools) and it will tell you if you're on target."
    ].join("\n")
}

const applyPreset = async (service: StudioService, preset: PresetAlias, targetQuery: Option<string>): Promise<string> => {
    const target = resolveTarget(service, targetQuery)
    if (isDefined(target.error)) {return target.error}
    const unit = target.unit as Unit
    const response = await fetch(`/files/${preset.file}`)
    if (!response.ok) {return `I couldn't download the ${preset.name} preset file. Check your connection and try again.`}
    // The .opb file is a zip bundle; the decoder needs the raw preset bytes inside it.
    let bytes: ArrayBuffer
    try {
        bytes = (await PresetBundle.decode(await response.arrayBuffer())).data
    } catch (error) {
        return `I couldn't read the ${preset.name} preset file (${error instanceof Error ? error.message : String(error)}). ` +
            `You can load it by hand: download '${preset.file}' from the dashboard, then in the studio menu choose Import → Preset Bundle.`
    }
    const before = effectCount(unit)
    let failure: Option<string> = Option.None
    service.project.editing.modify(() => {
        const attempt = PresetDecoder.insertEffectChain(bytes, unit.adapter.box.audioEffects,
            Number.MAX_SAFE_INTEGER, PresetHeader.ChainKind.Audio)
        if (attempt.isFailure()) {failure = Option.wrap(attempt.failureReason())}
    })
    const added = effectCount(unit) - before
    if (failure.nonEmpty() || added <= 0) {
        return `I couldn't apply ${preset.name} to '${unit.label}' automatically${failure.nonEmpty() ? ` (${failure.unwrap()})` : ""}. ` +
            `You can load it by hand: download '${preset.file}' from the dashboard, then in the studio menu choose Import → Preset Bundle, and add it from the + effect list on the '${unit.label}' track.`
    }
    return `Done — ${preset.name} applied to '${unit.label}' (${added} effect${added === 1 ? "" : "s"} added: ${effectNames(unit).join(", ")}).`
}

const addEffect = (service: StudioService, effect: EffectAlias, targetQuery: Option<string>): string => {
    const target = resolveTarget(service, targetQuery)
    if (isDefined(target.error)) {return target.error}
    const unit = target.unit as Unit
    const before = effectCount(unit)
    service.project.editing.modify(() => {
        service.project.api.insertEffect(unit.adapter.box.audioEffects, EffectFactories.AudioNamed[effect.key])
    })
    const added = effectCount(unit) - before
    if (added <= 0) {return `That didn't work — ${effect.name} was not added to '${unit.label}'. Try selecting the track in the studio and telling me again.`}
    return `Done — ${effect.name} added to '${unit.label}'. Its controls are in the Devices panel at the bottom when the track is selected.`
}

const matchEffect = (text: string): Option<EffectAlias> => {
    for (const effect of EFFECTS) {
        if (effect.patterns.some(pattern => text.includes(pattern))) {return Option.wrap(effect)}
    }
    return Option.None
}

const matchPreset = (text: string): Option<PresetAlias> => {
    for (const preset of PRESETS) {
        if (preset.patterns.some(pattern => text.includes(pattern))) {return Option.wrap(preset)}
    }
    return Option.None
}

// ---------------------------------------------------------------------------
// Knowledge base: short answers built from this app's real content (Quick
// Start, the dashboard guides, the tour, /helper/ and /songs/).
// ---------------------------------------------------------------------------

type KbEntry = {readonly patterns: ReadonlyArray<RegExp>, readonly answer: string}
const KB: ReadonlyArray<KbEntry> = [
    {
        patterns: [/how.*(record|recording)/, /record.*(vocal|voice|sing)/, /where.*record/],
        answer: "Recording: pick a quiet room, mic about a hand-span (15–20 cm) from the mouth, gain so the loudest lines stay below the red. Arm the track (the round record button on the track), then press the red record button in the top bar — or just tell me 'record'. Record dry and add effects afterwards. The full guide is on the dashboard: 'Recording vocals — quick guide'."
    },
    {
        patterns: [/autotune/, /pitch correction/, /tune.*(voice|vocal)/],
        answer: "Autotune lives in the audio effects: select your vocal track, open the Devices panel at the bottom, press + and choose 'Autotune'. Faster: tell me 'add autotune to Vocals', or 'apply SK Autotune to Vocals' for the ready-made preset (C Major, full amount). Set its key to your song's key."
    },
    {
        patterns: [/stem/, /demux/, /separate/, /split.*song/, /isolate/, /remove.*vocal/, /extract.*vocal/],
        answer: "Stem splitting is Neural Demux: studio menu → Import → Neural Demux, pick your audio file, press Separate — you get drums, bass, other and vocals as separate tracks. The first run downloads a ~300 MB model once (dashboard button 'Prepare Stem Splitter' does it in advance). Or tell me 'split this song into stems' and I'll start it."
    },
    {
        patterns: [/how.*export/, /export.*(song|track|mix)/, /mixdown/, /bounce/, /render.*song/, /download.*(song|mix)/, /save.*(mp3|wav)/],
        answer: "Export: studio menu → Export → Mixdown, choose WAV (or MP3), press Export and pick where to save. For Spotify and YouTube aim for about −14 LUFS loudness — the SK Mastering Chain's Maximizer helps. Or tell me 'export the song'."
    },
    {
        patterns: [/how.*save/, /save.*project/, /backup/, /not lose/, /keep.*work/],
        answer: "Projects live in this browser, so back them up: menu → Save Bundle File to Disk saves the whole project as one .odb file. The dashboard's Backup & Sync panel copies everything to Dropbox or Google Drive. Plain 'save' (Ctrl+S) stores it in the browser. Tell me 'save a bundle' and I'll start it."
    },
    {
        patterns: [/preset/, /vocal chain/, /ready-made/, /ready made/],
        answer: "The SK presets are files on the dashboard (SK Vocal Chain, SK Radio Vocal, SK Podcast Voice, SK Lo-Fi Chain, SK Mastering Chain, SK Autotune). Easiest: tell me 'apply SK Vocal Chain to Vocals' and I'll load it for you. By hand: download the .opb, menu → Import → Preset Bundle, then it appears in the + effect list."
    },
    {
        patterns: [/sample/, /loop/, /beat.*from/, /drum.*loop/, /find.*sound/],
        answer: "Beats and loops: open Samples on the left of the studio, expand openDAW → Loops, and drag drums, bass or hats onto the timeline. There are also Loopmasters and ModeAudio packs in the same browser. The dashboard's Drum Pack zip gives you one-shot kicks, snares and hats to drag in."
    },
    {
        patterns: [/piano roll/, /write.*(note|melody)/, /add.*note/, /melody.*in the studio/, /midi.*note/],
        answer: "Notes: add an instrument (Add instrument → Nano is a good start), double-click its empty track lane to open the piano roll, then double-click the grid to place notes. Single clicks don't place notes — it's double-click. Or tell me 'add instrument track' to get the track first."
    },
    {
        patterns: [/chord/, /progression/, /melody idea/, /helper/],
        answer: "The Chord & Melody Helper (dashboard link, /helper/) gives you chord progressions and a melody idea for any key and mood, plays a preview, and downloads a MIDI file. Bring the MIDI into the studio by right-clicking a note track's header in the timeline and choosing 'Import MIDI File...'."
    },
    {
        patterns: [/publish/, /share.*song/, /songs page/, /put.*online/, /release/],
        answer: "Finished songs go on the Published Songs page (/songs/, linked from the dashboard): export your mixdown, then the audio file plus one line in songs.json (title, artist, file) publishes it with a player, cover art and a share link."
    },
    {
        patterns: [/soundfont/, /sf2/, /real instrument/, /piano sound/, /orchestra/],
        answer: "Soundfonts give you real sampled instruments: menu → Import → Soundfont Files and load the free TimGM6mb.sf2 from the dashboard — a whole band (pianos, strings, brass…). Then add a Soundfont instrument and pick the sound."
    },
    {
        patterns: [/tempo/, /bpm/, /speed.*song/, /faster|slower/],
        answer: "Tempo is the BPM number in the top bar (next to the time signature) — click it to type a new one. Or tell me 'set tempo to 120'."
    },
    {
        patterns: [/change.*key/, /song key/, /what key/, /scale/],
        answer: "The song key shows in the top bar (like 'Cmaj'). Click it to change root and scale. Or tell me 'set key to A minor'."
    },
    {
        patterns: [/mixer/, /channel strip/, /fader/],
        answer: "The mixer is one of the screen icons at the top-right of the studio (the faders icon), or tell me 'show the mixer'. Each channel has volume, pan, mute and solo — or just tell me, e.g. 'mute the Beat' or 'set Vocals volume to -6 dB'."
    },
    {
        patterns: [/undo/, /redo/, /mistake/],
        answer: "Undo is Ctrl+Z, redo is Ctrl+Shift+Z — the arrows at the top-left of the studio do the same. Almost everything I do for you can be undone that way too."
    },
    {
        patterns: [/shortcut/, /keyboard/],
        answer: "Main shortcuts: Space play/pause · . stop · ←/→ move playhead · R record · Ctrl+S save · Ctrl+Shift+S save as · Ctrl+O open · Ctrl+Z / Ctrl+Shift+Z undo/redo · Ctrl+A select all · Delete · M mute selected · Ctrl+Shift+L loop selection. The dashboard's 'Keyboard shortcuts' panel lists them all."
    },
    {
        patterns: [/metronome/, /click track/, /count.in/],
        answer: "The metronome is the icon in the top bar next to the transport — click it to switch the click on or off; its volume and count-in settings are in the same place."
    },
    {
        patterns: [/effect/, /reverb.*where|where.*reverb/, /add.*effect/],
        answer: "Effects live in the Devices panel at the bottom of the studio: select a track, press + under its devices, and pick from the list (Revamp is the EQ, plus Compressor, Free Reverb, Delay, Autotune, Maximizer…). Or tell me 'add reverb to Vocals' and I'll do it."
    },
    {
        patterns: [/template/, /start.*song/, /begin/, /new song/],
        answer: "Fastest start: the Song Template on the dashboard — Vocals (with a full vocal chain), Beat and Bass tracks ready. Tell me 'open the song template' and I'll open it right here. The Beat Template opens with a synth, a bass and a loops track."
    },
    {
        patterns: [/install/, /home screen/, /app icon/, /phone/],
        answer: "You can install SK-Music-Studio like an app: open the site on your phone, then the browser menu → 'Add to Home screen' (or Install). It opens full-screen with its own icon."
    },
    {
        patterns: [/loud/, /lufs/, /mastering/, /master.*song/, /final polish/],
        answer: "Mastering: put the SK Mastering Chain (Revamp EQ + Maximizer) on your main track or the output — tell me 'apply SK Mastering Chain to master'. Aim for about −14 LUFS for Spotify/YouTube, and keep peaks just under 0 dB so nothing clips."
    },
    {
        patterns: [/load.*beat/, /beat library/, /ready.*beat/, /which beats/, /what beats/],
        answer: "Ready beats live in the beat library (/files/beats/). Tell me 'load beat drum loop' or 'load beat bass line' and I'll put it on a track for you. More beats can be added as audio files in /files/beats/ — the dashboard's 'Beats & Drums' section explains how."
    },
    {
        patterns: [/check.*(loud|master)/, /loudness.*check/, /master checker/, /how loud/],
        answer: "The Master Checker (dashboard → Tools, or /master-check/) measures your exported song in the browser: overall loudness in LUFS plus the peak, with plain verdicts for Spotify/YouTube (−14 LUFS) and Apple Music (−16 LUFS). Export first, then drop the file in."
    },
    {
        patterns: [/chop/, /slice/, /chopper/],
        answer: "The Sample Chopper (dashboard → Tools, or /chopper/) cuts a loop into slices in your browser — equal parts or on the hits — and downloads them as WAVs. Drag the slices onto a track in the studio, or into the Nano sampler or a Playfield instrument, and rearrange them into your own beat."
    },
    {
        patterns: [/who are you/, /what are you/, /what can you do/, /help/],
        answer: OPERATOR_HELP
    }
]

const answerQuestion = (text: string): Option<string> => {
    for (const entry of KB) {
        if (entry.patterns.some(pattern => pattern.test(text))) {return Option.wrap(entry.answer)}
    }
    return Option.None
}

// ---------------------------------------------------------------------------

export namespace OperatorEngine {
    export const handle = async (service: StudioService, rawInput: string): Promise<string> => {
        const input = rawInput.trim()
        const text = normalize(input)
        if (text.length === 0) {return "Type what you want — e.g. 'set tempo to 120' or 'how do I record?'."}
        try {
            return await dispatch(service, text, input)
        } catch (error) {
            console.warn("Operator command failed", error)
            return `That didn't work (${error instanceof Error ? error.message : String(error)}). Nothing was changed — try again, or do it by hand and I'll guide you if you ask 'how'.`
        }
    }
}

const dispatch = async (service: StudioService, text: string, input: string): Promise<string> => {
    // Greetings & help
    if (/^(hi|hello|hey|yo)\b/.test(text) || text === "help" || /what can you do/.test(text)) {
        return `Hi — I'm your studio operator. Tell me what to do and I'll do it in the studio.\n${OPERATOR_HELP}`
    }

    // Questions first when they are phrased as questions; if the knowledge
    // base has no answer, fall through — it may still be a command in
    // question form ("what tracks do I have?", "what is the tempo?").
    const isQuestion = /^(how|where|what|why|when|which|who)\b/.test(text) || input.trim().endsWith("?")
    if (isQuestion) {
        // Live readbacks beat the knowledge base: "what is the tempo?" wants the number.
        if (service.hasProfile && /\b(what|which) (is|are) (the )?(tempo|bpm)/.test(text)) {
            const bpm = Math.round(service.project.timelineBoxAdapter.box.bpm.getValue())
            return `The tempo is ${bpm} BPM. Say 'set tempo to …' to change it.`
        }
        if (service.hasProfile && /\b(what|which) (is|are) (the )?(song )?key/.test(text)) {
            const key = service.project.timelineBoxAdapter.keyTrack.keyAt(service.engine.position.getValue())
            return `The song key is ${ROOT_NAMES[key.root]} (root note). Say 'set key to A minor' to change it.`
        }
        const answer = answerQuestion(text)
        if (answer.nonEmpty()) {return answer.unwrap()}
    }

    // --- Macros (several steps in one command) --------------------------------
    if (/\bset ?up\b[^.]*\brecording session\b/.test(text) || /\brecording session\b/.test(text)) {
        return macroRecordingSession(service)
    }
    if (/\bset ?up\b[^.]*\bbeat session\b/.test(text) || /\bbeat session\b/.test(text)) {
        return macroBeatSession(service)
    }
    if (/\bmaster (my|the|this) song\b/.test(text) || text === "master it" || /\bmaster the song\b/.test(text)) {
        return macroMasterSong(service)
    }

    // --- Load a beat by name -----------------------------------------------------
    const loadBeatMatch = !text.includes("template")
        ? (text.match(/\bload\b[^.]*\bbeat\b[^.]*$/) ?? text.match(/\bbeat called\s+(.+)$/))
        : null
    if (loadBeatMatch) {
        const noProject = needProject(service)
        if (noProject.nonEmpty()) {return noProject.unwrap()}
        const name = text
            .replace(/\b(load|put|add|get|fetch|the|a|an|beat|called|please|on|onto|track|in|into|studio)\b/g, " ")
            .replace(/\s+/g, " ").trim()
        if (name.length === 0) {
            const beats = await fetchBeats()
            const names = beats.map(beat => `'${beat.name}'`).join(", ")
            return beats.length > 0
                ? `Which beat? The library has: ${names}. Say 'load beat' plus the name.`
                : "There are no beats in the beat library yet — the dashboard's 'Beats & Drums' section explains how to add them."
        }
        return loadBeat(service, name)
    }

    // --- Project-level commands (also work without an open project) ---------
    if (/\b(song template)\b/.test(text) && /\b(open|load|use|start|get)\b/.test(text)) {
        return openBundle(service, "/files/song-template.odb", "Song Template")
    }
    if (/\b(beat template)\b/.test(text) && /\b(open|load|use|start|get)\b/.test(text)) {
        return openBundle(service, "/files/beat-template.odb", "Beat Template")
    }
    const genreTemplate = GENRE_TEMPLATES.find(entry => text.includes(entry.pattern))
    if (genreTemplate && /\btemplate\b/.test(text) && /\b(open|load|use|start|get)\b/.test(text)) {
        return openBundle(service, `/files/${genreTemplate.file}`, genreTemplate.name)
    }
    if (/\bnew project\b/.test(text) || /\bcreate (a )?project\b/.test(text) || /\bstart (a )?new song\b/.test(text)) {
        await withoutTourOffer(() => service.newProject())
        return service.hasProfile
            ? "New project started — blank timeline, tempo 120. Say 'add audio track' or 'open the song template' to build on it."
            : "The new project was cancelled — your current project is still open."
    }

    const noProject = needProject(service)
    if (noProject.nonEmpty()) {return noProject.unwrap()}
    const {project, engine} = service

    // --- Transport -----------------------------------------------------------
    if (/\bstop recording\b/.test(text)) {
        if (project.isRecording()) {project.stopRecording(); return "Recording stopped. The take stays on the armed track."}
        return "Nothing is recording right now."
    }
    if (/^(please )?(record|start recording|hit record)\b/.test(text)) {
        project.startRecording(true)
        return project.isRecording()
            ? "Recording — count-in is on. Say 'stop' when you're done. If nothing lands, the track needs arming first (the round button on the track)."
            : "Recording didn't start — no track is armed for recording. Click the round arm button on your track, then tell me 'record' again."
    }
    if (/^(please )?(stop|pause)\b/.test(text)) {
        engine.stop()
        return "Stopped."
    }
    if (/^(please )?(play|start|resume|press play)\b/.test(text) && !/\b(record|template)\b/.test(text)) {
        engine.play()
        return "Playing. Say 'stop' to stop."
    }

    // --- Tempo & key ----------------------------------------------------------
    const tempoMatch = text.match(/(?:tempo|bpm)[^0-9]*(\d{2,3})|(\d{2,3})\s*(?:bpm|beats per minute)/)
    if (tempoMatch && /\b(set|change|make|to)\b/.test(text)) {
        const bpm = parseInt((tempoMatch[1] ?? tempoMatch[2]) as string, 10)
        project.editing.modify(() => project.api.setBpm(bpm))
        const actual = Math.round(project.timelineBoxAdapter.box.bpm.getValue())
        return `Tempo set to ${actual} BPM.`
    }
    if (/\b(what|which) (is|are) (the )?(tempo|bpm)/.test(text)) {
        return `The tempo is ${Math.round(project.timelineBoxAdapter.box.bpm.getValue())} BPM. Say 'set tempo to …' to change it.`
    }
    const keyMatch = text.match(/\bkey (?:to )?([a-g][#b]?)\s*(major|minor|maj|min)?\b/) ??
        text.match(/\bset (?:the )?(?:song )?key (?:to )?([a-g][#b]?)\s*(major|minor|maj|min)?\b/)
    if (keyMatch) {
        const root = NOTE_ROOTS[keyMatch[1]]
        if (isDefined(root)) {
            const minor = keyMatch[2] === "minor" || keyMatch[2] === "min"
            const {root: rootField, scale} = project.timelineBoxAdapter.keyTrack.object
            project.editing.modify(() => {
                rootField.setValue(root)
                scale.setValue(minor ? Harmony.NaturalMinorBits : Harmony.MajorBits)
            })
            return `Key set to ${ROOT_NAMES[root]} ${minor ? "minor" : "major"}.`
        }
    }
    if (/\b(what|which) (is|are) (the )?(song )?key/.test(text)) {
        const key = project.timelineBoxAdapter.keyTrack.keyAt(engine.position.getValue())
        return `The song key is ${ROOT_NAMES[key.root]} (root note). Say 'set key to A minor' to change it.`
    }

    // --- Screens ---------------------------------------------------------------
    if (/\bmixer\b/.test(text) && /\b(show|open|go|switch)\b/.test(text)) {
        service.switchScreen("mixer")
        return "Mixer open — faders, pan, mute and solo for every track. Say 'show the timeline' to go back."
    }
    if (/\b(piano roll|editor)\b/.test(text) && /\b(show|open|go|switch)\b/.test(text)) {
        service.switchScreen("piano")
        return "Piano screen open. Double-click a note track's lane to edit its notes in the piano roll."
    }
    if (/\b(timeline|studio|main screen)\b/.test(text) && /\b(show|open|go|switch|back)\b/.test(text)) {
        service.switchScreen("default")
        return "Timeline open."
    }
    if (/\bdashboard\b/.test(text) && /\b(show|open|go|switch|back)\b/.test(text)) {
        await service.closeProject()
        return "Dashboard open. Your project stays saved in this browser — reopen it from the dashboard's Projects list."
    }

    // --- Tracks ------------------------------------------------------------------
    if (/\b(list|show|what|which)\b[^.]*\btracks\b/.test(text) || text === "list tracks") {
        const all = tracks(service)
        if (all.length === 0) {return "No tracks yet. Say 'add audio track', 'add instrument track', or 'open the song template'."}
        const lines = all.map((unit, index) => {
            const fx = effectNames(unit)
            const state = unit.adapter.box.mute.getValue() ? " (muted)" : ""
            return `${index + 1}. ${unit.label}${state}${fx.length > 0 ? ` — effects: ${fx.join(", ")}` : ""}`
        })
        return `Your tracks:\n${lines.join("\n")}`
    }
    // "add EQ to Audio Track" names the default track, it is not a request for
    // a new track: an effect (or preset) add aimed at a track with to/on/onto
    // must fall through to the effects/preset handling below instead of
    // creating a fresh track here. Plain "add audio track" has no effect and
    // no target, so it still creates a track.
    const effectOrPresetAdd = (matchEffect(text).nonEmpty() || matchPreset(text).nonEmpty())
        && /\b(to|on|onto)\b/.test(text)
    if (!effectOrPresetAdd && (/\badd\b[^.]*\b(audio|tape) track\b/.test(text) || /\bnew audio track\b/.test(text))) {
        let label = ""
        project.editing.modify(() => {
            const product = project.api.createInstrumentAt(InstrumentFactories.Tape,
                SpotlightCreate.insertionAfterEditing(project))
            label = product.instrumentBox.label.getValue()
        })
        return `Audio track added ('${label}') — drag audio files onto it, or arm it and record. Say 'rename ${label} to …' to name it.`
    }
    const instrumentMatch = INSTRUMENTS.find(entry => text.includes(entry.pattern) && /\b(add|create|new|insert)\b/.test(text))
    // Same guard as above: "add reverb to Nano" names an existing track, it
    // is not a request for a new instrument track.
    if (!effectOrPresetAdd && (isDefined(instrumentMatch) || /\badd\b[^.]*\b(instrument|synth|midi) track\b/.test(text) || /\bnew instrument\b/.test(text))) {
        const factory = isDefined(instrumentMatch) ? InstrumentFactories.Named[instrumentMatch.key] : InstrumentFactories.Nano
        let label = ""
        project.editing.modify(() => {
            const product = project.api.createInstrumentAt(factory, SpotlightCreate.insertionAfterEditing(project))
            label = product.instrumentBox.label.getValue()
        })
        return `Instrument track added ('${label}'). Double-click its lane to open the piano roll and place notes.`
    }

    // --- Rename --------------------------------------------------------------------
    const renameMatch = text.match(/\brename\s+(.+?)\s+to\s+(.+)$/)
    if (renameMatch) {
        const found = findUnit(service, renameMatch[1])
        if (found.isEmpty()) {return `I couldn't find a track called '${renameMatch[1]}'. Say 'list tracks' to see the names.`}
        const unit = found.unwrap()
        const newName = input.match(/\bto\s+(.+)$/i)?.[1]?.trim() ?? renameMatch[2]
        project.editing.modify(() => {unit.adapter.input.label = newName})
        return `Renamed '${unit.label}' to '${newName}'.`
    }

    // --- Mute / solo -----------------------------------------------------------------
    const muteMatch = text.match(/\b(mute|unmute|solo|unsolo)\s+(.+)$/)
    if (muteMatch) {
        const action = muteMatch[1]
        const found = findUnit(service, muteMatch[2])
        if (found.isEmpty()) {return `I couldn't find a track called '${cleanName(muteMatch[2])}'. Say 'list tracks' to see the names.`}
        const unit = found.unwrap()
        const box = unit.adapter.box
        project.editing.modify(() => {
            if (action === "mute") {box.mute.setValue(true)}
            if (action === "unmute") {box.mute.setValue(false)}
            if (action === "solo") {box.solo.setValue(true)}
            if (action === "unsolo") {box.solo.setValue(false)}
        })
        const state = action === "mute" ? box.mute.getValue() : action === "unmute" ? !box.mute.getValue()
            : action === "solo" ? box.solo.getValue() : !box.solo.getValue()
        return state
            ? `Done — '${unit.label}' is ${action === "mute" || action === "unmute" ? (action === "mute" ? "muted" : "unmuted") : (action === "solo" ? "soloed" : "not soloed anymore")}.`
            : `That didn't take — '${unit.label}' didn't change. Try clicking the track in the studio first.`
    }

    // --- Volume & pan ------------------------------------------------------------------
    const volumeMatch = text.match(/\bset\s+(.+?)\s+volume\s+to\s+(-?\d+(?:\.\d+)?)\s*(db|%)?/) ??
        text.match(/\b(.+?)\s+volume\s+(?:to\s+)?(-?\d+(?:\.\d+)?)\s*(db|%)?/)
    if (volumeMatch) {
        const target = resolveTarget(service, Option.wrap(volumeMatch[1]))
        if (isDefined(target.error)) {return target.error}
        const unit = target.unit as Unit
        const value = parseFloat(volumeMatch[2])
        const box = unit.adapter.box
        if (volumeMatch[3] === "%") {
            // box.volume stores decibels (see DawProjectExporter: dbToGain(box.volume)).
            // A percent is a fader position, so convert position -> dB with the same
            // mapping the UI fader uses before writing the field.
            const position = Math.min(1, Math.max(0, value / 100))
            const db = AudioUnitBoxAdapter.VolumeMapper.y(position)
            project.editing.modify(() => box.volume.setValue(db))
            return `'${unit.label}' volume set to ${value}% (${db.toFixed(1)} dB).`
        }
        // box.volume stores decibels directly — write the dB value itself and read
        // the field back as-is (applying the fader mapping here would store a
        // normalised 0..1 value in a decibel field).
        const db = Math.max(-96.0, Math.min(6.0, value))
        project.editing.modify(() => box.volume.setValue(db))
        const actual = box.volume.getValue()
        return `'${unit.label}' volume set to ${actual.toFixed(1)} dB.`
    }
    const panMatch = text.match(/\bpan\s+(.+?)\s+(left|right|center|centre)\b/) ??
        text.match(/\b(.+?)\s+(?:to the\s+)?(left|right|center|centre)\b/)
    if (panMatch && /\bpan|left|right|center|centre\b/.test(text)) {
        const target = resolveTarget(service, Option.wrap(panMatch[1]))
        if (isDefined(target.error)) {return target.error}
        const unit = target.unit as Unit
        const pan = panMatch[2] === "left" ? -0.75 : panMatch[2] === "right" ? 0.75 : 0
        // box.panning stores a bipolar value (-1..+1, 0 = center) — write it directly.
        project.editing.modify(() => unit.adapter.box.panning.setValue(pan))
        return `'${unit.label}' panned ${panMatch[2] === "centre" ? "center" : panMatch[2]}.`
    }

    // --- Presets -------------------------------------------------------------------------
    const preset = matchPreset(text)
    if (preset.nonEmpty() && /\b(apply|load|use|put|add)\b/.test(text)) {
        const targetMatch = text.match(/\b(?:to|on|onto)\s+(.+)$/)
        return applyPreset(service, preset.unwrap(), isDefined(targetMatch) ? Option.wrap(targetMatch[1]) : Option.None)
    }

    // --- Effects ---------------------------------------------------------------------------
    if (/\b(add|put|insert|give)\b/.test(text)) {
        const effect = matchEffect(text)
        if (effect.nonEmpty()) {
            const targetMatch = text.match(/\b(?:to|on|onto)\s+(.+)$/)
            return addEffect(service, effect.unwrap(), isDefined(targetMatch) ? Option.wrap(targetMatch[1]) : Option.None)
        }
    }
    const effectsOnMatch = text.match(/\bwhat effects\b[^.]*\b(?:on|in)\s+(.+)$/) ?? text.match(/\beffects on\s+(.+)$/)
    if (effectsOnMatch) {
        const target = resolveTarget(service, Option.wrap(effectsOnMatch[1]))
        if (isDefined(target.error)) {return target.error}
        const unit = target.unit as Unit
        const fx = effectNames(unit)
        return fx.length > 0
            ? `'${unit.label}' has: ${fx.join(", ")}.`
            : `'${unit.label}' has no effects yet. Say 'add reverb to ${unit.label}' or 'apply SK Vocal Chain to ${unit.label}'.`
    }

    // --- Stems, export, save ------------------------------------------------------------------
    if (/\b(split|separate|demux)\b/.test(text) || /\bstems?\b/.test(text) && /\b(split|make|get|extract|create)\b/.test(text)) {
        NeuralDemux.run(service).catch(() => {})
        return "Neural Demux started — here's what happens next:\n1. In the dialog, press 'Browse…' and pick your audio file (the song you want split).\n2. Keep the htdemucs model and press 'Separate'.\n3. The first run downloads the ~300 MB model once; then you get drums, bass, other and vocals as separate tracks."
    }
    if (/\b(export|mixdown|bounce|render)\b/.test(text)) {
        service.exportMixdown().catch(() => {})
        return "Export Mixdown opened. Choose WAV for full quality (MP3 for a small file), press Export, then pick where to save it. Tip: for Spotify/YouTube aim for about −14 LUFS — 'apply SK Mastering Chain to master' first if you haven't mastered."
    }
    if (/\bsave\b/.test(text)) {
        if (/\b(bundle|disk|file|backup)\b/.test(text)) {
            service.exportBundle().catch(() => {})
            return "Save Bundle opened — pick where to save the .odb file. That file is your whole project: keep it safe as your backup."
        }
        await service.projectProfileService.save()
        return "Project saved in this browser. For a file you can keep or send, say 'save a bundle'."
    }

    // --- Fallback: maybe it's a question we know ----------------------------------------------
    const answer = answerQuestion(text)
    if (answer.nonEmpty()) {return answer.unwrap()}

    const effectHint = matchEffect(text)
    const presetHint = matchPreset(text)
    const hint = effectHint.nonEmpty()
        ? `\nClosest match: to add that effect, say 'add ${effectHint.unwrap().name.toLowerCase()} to <track name>'.`
        : presetHint.nonEmpty()
            ? `\nClosest match: say 'apply ${presetHint.unwrap().name} to <track name>'.`
            : ""
    return `I didn't understand that — I only do what's on my list, and I never guess.${hint}\n${OPERATOR_HELP}`
}
