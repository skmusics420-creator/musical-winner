import {isDefined, Option, UUID} from "@opendaw/lib-std"
import {IndexedBox} from "@opendaw/lib-box"
import {Harmony, PPQN} from "@opendaw/lib-dsp"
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
    "• Move the playhead — 'move the playhead right', 'go to bar 5', 'back to the start'",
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

// An effect/preset add aimed at "the audio track" in a project with no tracks
// yet used to dead-end ("I couldn't find a track called 'audio track'").
// The intent is unambiguous there, so make the audio track and add the
// effect to it. A named target ("Vocals") still errors — we never invent a
// named track — and with tracks present, an unmatched name still errors.
const ensureAudioTrack = (service: StudioService, targetQuery: Option<string>): {unit?: Unit, created?: boolean, error?: string} => {
    const target = resolveTarget(service, targetQuery)
    if (isDefined(target.unit) || tracks(service).length > 0) {return target}
    const q = targetQuery.nonEmpty() ? cleanName(normalize(targetQuery.unwrap())) : ""
    if (q !== "" && q !== "audio" && q !== "tape") {return target}
    let label = ""
    service.project.editing.modify(() => {
        label = service.project.api.createInstrumentAt(InstrumentFactories.Tape,
            SpotlightCreate.insertionAfterEditing(service.project)).instrumentBox.label.getValue()
    })
    const created = findUnit(service, label)
    if (created.isEmpty()) {return target}
    return {unit: created.unwrap(), created: true}
}

const applyPreset = async (service: StudioService, preset: PresetAlias, targetQuery: Option<string>): Promise<string> => {
    const target = ensureAudioTrack(service, targetQuery)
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
    const made = target.created ? `No tracks yet, so I made an audio track ('${unit.label}'). ` : ""
    return `${made}Done — ${preset.name} applied to '${unit.label}' (${added} effect${added === 1 ? "" : "s"} added: ${effectNames(unit).join(", ")}).`
}

const addEffect = (service: StudioService, effect: EffectAlias, targetQuery: Option<string>): string => {
    const target = ensureAudioTrack(service, targetQuery)
    if (isDefined(target.error)) {return target.error}
    const unit = target.unit as Unit
    const before = effectCount(unit)
    service.project.editing.modify(() => {
        service.project.api.insertEffect(unit.adapter.box.audioEffects, EffectFactories.AudioNamed[effect.key])
    })
    const added = effectCount(unit) - before
    if (added <= 0) {return `That didn't work — ${effect.name} was not added to '${unit.label}'. Try selecting the track in the studio and telling me again.`}
    const made = target.created ? `No tracks yet, so I made an audio track ('${unit.label}'). ` : ""
    return `${made}Done — ${effect.name} added to '${unit.label}'. Its controls are in the Devices panel at the bottom when the track is selected.`
}

// Live readback of a track's effects. Shared by the "effects on X" branch and
// the question handling below, so both wordings answer the same way.
const listEffects = (service: StudioService, query: string): string => {
    const target = resolveTarget(service, Option.wrap(query))
    if (isDefined(target.error)) {return target.error}
    const unit = target.unit as Unit
    const fx = effectNames(unit)
    return fx.length > 0
        ? `'${unit.label}' has: ${fx.join(", ")}.`
        : `'${unit.label}' has no effects yet. Say 'add reverb to ${unit.label}' or 'apply SK Vocal Chain to ${unit.label}'.`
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
        answer: "Projects live in this browser, so back them up: press Cloud in the top bar to save projects to your own cloud account and open them on any computer. Menu → Save Bundle File to Disk saves the whole project as one .odb file, and the dashboard's Backup & Sync panel copies everything to Dropbox or Google Drive. Plain 'save' (Ctrl+S) stores it in the browser. Tell me 'save a bundle' and I'll start it."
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
        // "how do I add reverb" is a question, not a command: without the
        // how-patterns below it matched no KB entry and fell through to the
        // add-effect branch, silently adding the effect to the selected
        // track. A question must never mutate the project.
        patterns: [/effect/, /reverb.*where|where.*reverb/, /add.*effect/,
            /how.*(add|apply|put|use).*?(reverb|eq|equali[sz]er|delay|echo|compressor|limiter|autotune|gate|distortion|vocoder|effect)/,
            /(best way|how to).*?(add|apply|put|use).*?(reverb|eq|equali[sz]er|delay|echo|compressor|limiter|autotune|gate|distortion|vocoder|effect)/],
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
    // Greetings & help — only when the greeting IS the message. "hey how do
    // I add reverb" / "hi, add reverb to Vocals" carry a real question or
    // command after the greeting and must reach those branches, not the
    // generic help text.
    if (/^(hi|hello|hey|yo)( there| operator| muse)?$/.test(text) || text === "help" || /what can you do/.test(text)) {
        return `Hi — I'm your studio operator. Tell me what to do and I'll do it in the studio.\n${OPERATOR_HELP}`
    }

    // Questions first when they are phrased as questions; if the knowledge
    // base has no answer, fall through — it may still be a command in
    // question form ("what tracks do I have?", "what is the tempo?").
    // "can you tell me how to add reverb" is a question too: without the
    // can-you-tell-me-how patterns it fell through to the add-effect branch,
    // which read "add reverb" as a track name ("I couldn't find a track
    // called 'add reverb'"). "can you add reverb to Vocals" (no "how") is
    // still a command and must NOT match these patterns.
    // Polite prefixes are questions too: "please tell me how…", "I want to
    // know how…", "do you know how…", and a greeting before the question
    // ("hey how do I…") must not fall through to a mutating branch.
    const questionText = text.replace(/^(hi|hello|hey|yo)( there)? /, "")
    const isQuestion = /^(how|where|what|why|when|which|who)\b/.test(questionText)
        || /^(please )?(can|could) you (tell|show|explain)( me)? how\b/.test(questionText)
        || /^(please )?(tell|show|explain)( me)? how\b/.test(questionText)
        || /^i (want|need|would like) to know how\b/.test(questionText)
        || /^do you know how\b/.test(questionText)
        || input.trim().endsWith("?")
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
        // Live readback beats the knowledge base: "what effects are on Vocals?"
        // must list the track's real effects, not the generic effects how-to —
        // the KB's /effect/ pattern would otherwise answer first.
        if (service.hasProfile) {
            const effectsOn = text.match(/\bwhat effects\b[^.]*\b(?:on|in)\s+(.+)$/) ?? text.match(/\beffects on\s+(.+)$/)
            if (effectsOn) {return listEffects(service, effectsOn[1])}
        }
        const answer = answerQuestion(text)
        if (answer.nonEmpty()) {return answer.unwrap()}
    }

    // Negations never mutate: "don't add reverb to Vocals" / "do not mute
    // Vocals" used to fall through to the add/mute branches, which matched
    // the verb and did the exact opposite of what was asked (normalize()
    // turns "don't" into "don t"). A negated instruction changes nothing;
    // the user can rephrase with what they DO want.
    if (/^(hi |hello |hey |please |no |nope |wait )*(don t|do not|dont|never)\b/.test(text)
        || /^i (don t|do not) want\b/.test(text)
        || /^(can|could) you not\b/.test(text)) {
        return "Okay — I won't do that. Nothing was changed. Tell me what you do want, e.g. 'add reverb to Vocals' or 'mute the Beat'."
    }

    // No-need statements never mutate either: "no need to mute Vocals",
    // "you don't need to add reverb…" and "it's not necessary to pan…"
    // match no KB entry and none of the guards above (the negation guard
    // needs "don't" at the start), so they used to fall through to the
    // mute/add/tempo/pan branches and do the very thing just said to be
    // unnecessary. Saying there's no need to do it is telling me not to
    // bother — answer, change nothing. The verb list keeps read-only
    // statements out, and real commands ("mute Vocals, no need to ask
    // me first", "I need you to mute Vocals") carry none of these
    // openers and must NOT match this guard.
    if (/^(there s |there is )?no need to (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^(i|we|you) (don t|do not|dont) need to (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^(it s |it is )?not necessary to (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^it (isn t|is not) necessary to (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^you needn t (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)) {
        return "Understood — there's no need to do it, so I won't, and nothing was changed. If you change your mind, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Hold-off / rather-not statements never mutate either: "I'd rather
    // not mute Vocals", "I prefer not to pan the Beat" and "rather not
    // solo the Beat" match no KB entry and none of the guards above, so
    // they used to fall through to the mute/add/pan/tempo branches and
    // do the very thing just declined; the gerund forms ("hold off on
    // adding reverb…", "refrain from muting…", "avoid adding…") got the
    // generic didn't-understand instead of an answer. Declining is
    // telling me not to — answer, change nothing. Real commands carry
    // none of these openers ("add reverb to Vocals to avoid dryness"
    // has "avoid" mid-sentence, not at the start) and must NOT match.
    if (/^(please )?(hold off( on)?|refrain from|avoid) (adding|putting|inserting|giving|muting|unmuting|soloing|setting|panning|applying|renaming|recording|playing|stopping|exporting|saving|splitting|loading|opening|creating|starting|mastering)\b/.test(questionText)
        || /^(i d|i would|we d|we would) rather not (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^(i d|i would) rather you (didn t|did not|don t|do not) (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^(i|we) (would )?prefer not to (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^rather not (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)) {
        return "Holding off — I haven't done it, and nothing was changed. If you change your mind, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Advice questions never mutate either: "should I add reverb to
    // Vocals?" / "is it a good idea to mute Vocals?" match no KB entry, so
    // they used to fall through to the add/mute branches and just do it.
    // Asking whether is not telling me to — answer, change nothing.
    if (/^(should (i|we)|is it (a )?good idea|do you think i should|would it be (good|better|ok|okay))\b/.test(questionText)) {
        return "That's your call — I haven't changed anything. If you want it done, tell me as a command, e.g. 'add reverb to Vocals' or 'mute Vocals', and I'll do it straight away."
    }

    // Do/shall/is-it-ok questions never mutate either: "do I add reverb to
    // Vocals?", "shall I mute the Beat?", "is it ok to add delay…?" and
    // "do I need to mute Vocals?" match no KB entry and none of the
    // guards above, so they used to fall through to the add/mute/tempo/
    // pan branches and just do it. Asking me whether to do it is not
    // telling me to — answer, change nothing. The verb list keeps
    // read-only questions ("do we have effects on Vocals?") out, and
    // plain commands / "can you mute Vocals?" / "do it now, mute
    // Vocals" carry none of these openers and must NOT match.
    if (/^(do|shall) (i|we) ((need|have) to )?(add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^is it (ok|okay|alright) to (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)) {
        return "That's your call — asking me whether to do it isn't telling me to, so I haven't changed anything. If you want it done, tell me as a command, e.g. 'add reverb to Vocals' or 'mute Vocals', and I'll do it straight away."
    }

    // Hypotheticals never mutate either: "what if I add reverb to Vocals?"
    // / "if I mute the Beat…" / "suppose I add delay…" match no KB entry,
    // so they used to fall through to the add/mute branches and just do it.
    // Wondering what would happen is not asking for it to happen.
    if (/^(what if|if (i|we)|suppose|imagine|hypothetically)\b/.test(questionText)) {
        return "Good question to wonder about — I haven't changed anything. I can't preview it for you, but nothing here is permanent: tell me as a command, e.g. 'add reverb to Vocals' or 'mute Vocals', listen, and undo with Ctrl+Z if you don't like it."
    }

    // Past-status questions never mutate either: "did you add reverb to
    // Vocals?" / "did I mute the Beat?" match no KB entry, so they used to
    // fall through to the add/mute branches and do it (again — a second
    // reverb). Checking whether something already happened is not asking
    // for it to happen now. The have/has forms are the same question:
    // "have you put reverb on Vocals?" fell through to the add branch and
    // put it there, and "has reverb been added…?" got the generic
    // didn't-understand instead of an answer.
    if (/^did (you|i|we)\b/.test(questionText)
        || /^have (you|i|we)\b/.test(questionText)
        || /^has\b.*\bbeen\b/.test(questionText)) {
        return "I haven't done it just now — asking whether it already happened doesn't make me do it, and nothing was changed. Check the track (say 'list tracks' or 'what effects are on Vocals?'), and if you want it done, tell me as a command, e.g. 'add reverb to Vocals'."
    }

    // Permission / possibility questions never mutate either: "can I add
    // reverb to Vocals?" / "could I mute the Beat?" / "is it possible to
    // add delay…?" match no KB entry, so they used to fall through to the
    // add/mute/pan branches and just do it. Asking whether you may is not
    // asking me to — "can you add reverb to Vocals?" (you, not I/we) is
    // still a command and must NOT match this guard.
    if (/^(can|could|may) (i|we)\b/.test(questionText)
        || /^is it possible (to|for (me|us) to)\b/.test(questionText)) {
        return "Yes, you can — and I haven't changed anything yet. If you want me to do it, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Deferred / reminder requests never mutate now either: "remind me to
    // add reverb to Vocals", "add reverb to Vocals later" and "tomorrow
    // mute the Beat" match no KB entry, so they used to fall through to
    // the add/mute branches and do it immediately. I have no reminder or
    // scheduling, so doing it now is the opposite of what was asked —
    // say so, change nothing, and let the user command it when ready.
    // Plain "add reverb to Vocals" (no later/tomorrow/remind) is still a
    // command and must NOT match this guard.
    if (/^remind me\b/.test(questionText)
        || /^(later|tomorrow|in a (minute|moment|bit))\b/.test(questionText)
        || /^(add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop)\b.*\b(later|tomorrow)( please)?$/.test(questionText)) {
        return "I can't set reminders or schedule things for later, so I haven't done it now and nothing was changed. When you're ready, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Tentative / thinking-out-loud never mutates either: "maybe add
    // reverb to Vocals", "perhaps mute Vocals" and "I might mute Vocals"
    // used to fall through to the add/mute branches and do it, while
    // "I'm thinking of adding reverb…" got the generic didn't-understand.
    // Thinking about it is not deciding it — answer, change nothing, and
    // let the user command it once they've decided. Plain "add reverb to
    // Vocals" / "can you add…" (no maybe/perhaps/thinking/might) is still
    // a command and must NOT match this guard.
    if (/^(maybe|perhaps)\b/.test(questionText)
        || /^i (m|am|was|have been) thinking (of|about)\b/.test(questionText)
        || /^thinking (of|about)\b/.test(questionText)
        || /^i might\b/.test(questionText)) {
        return "Sounds like you're still deciding — I haven't changed anything. When you've decided, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Reported speech never mutates either: "he said add reverb to
    // Vocals", "she told me to mute Vocals" and "my producer said to add
    // delay…" used to fall through to the add/mute branches and do it.
    // Telling me what someone else said is not commanding me — answer,
    // change nothing, and let the user command it themselves if they
    // agree. Plain "add reverb to Vocals" / "can you add…" (no reported
    // speaker) is still a command and must NOT match this guard.
    if (/^(he|she|they|we|i) (said|told|asked)\b/.test(questionText)
        || /^(my|the) \w+ (said|told|asked|wants)\b/.test(questionText)
        || /^(he|she|they) wants? (me|us) to\b/.test(questionText)) {
        return "Got it — that's what they said, so I haven't changed anything. If you want it done, tell me yourself as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Future-plan statements never mutate either: "I will add reverb to
    // Vocals", "I'm going to mute Vocals" and "I plan to add delay…"
    // used to fall through to the add/mute branches and do it now.
    // Stating your own plan is not commanding me — answer, change
    // nothing, and let the user command it when they want it done.
    // Plain "add reverb to Vocals" / "I want you to mute Vocals" (no
    // will/going-to/plan) is still a command and must NOT match.
    if (/^(i|we) (will|ll|shall)\b/.test(questionText)
        || /^(i|we) (m|am|are) (going|planning) to\b/.test(questionText)
        || /^(i|we) (plan|intend|aim) to\b/.test(questionText)) {
        return "Noted — that's your plan, so I haven't changed anything yet. When you want me to do it, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Remaining wh-questions never mutate either: "why add reverb to
    // Vocals?", "when should I mute Vocals?", "who told you to mute
    // Vocals?" and "what happens if I add reverb…?" match no KB entry and
    // none of the specific guards above, so they used to fall through to
    // the add/mute branches and just do it. A wh-question is asking, not
    // commanding — answer, change nothing. Read-only track/effects
    // queries ("what tracks do I have?", "what effects are on Vocals?")
    // still fall through to their listing branches, and plain commands
    // (no wh-word) are unaffected.
    if (/^(how|where|what|why|when|which|who)\b/.test(questionText)
        && !/\btracks\b/.test(questionText)
        && !/\bwhat effects\b/.test(questionText)) {
        return "Good question — I haven't changed anything, because asking about it isn't asking me to do it. If you want it done, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Wondering / not-sure never mutates either: "I wonder if I should
    // mute Vocals", "I was wondering whether to add reverb…" and "I'm not
    // sure whether to mute the Beat" used to fall through to the
    // add/mute branches and do it. Wondering is not deciding — answer,
    // change nothing. Plain commands carry none of these markers.
    if (/^(i|we) (m|am|are|was|were)? ?(wondering|wonder)\b/.test(questionText)
        || /^wondering\b/.test(questionText)
        || /^(i|we) (m|am|are) not sure\b/.test(questionText)
        || /^not sure\b/.test(questionText)
        || /^(i|we) (have not|haven t) decided\b/.test(questionText)
        || /^undecided\b/.test(questionText)) {
        return "Take your time deciding — I haven't changed anything, because wondering about it isn't asking me to do it. When you've decided, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Conditional-timing instructions never mutate now either: "once I
    // finish this take, add reverb to Vocals", "after the chorus, mute
    // Vocals" and "as soon as the take ends, mute the Beat" used to fall
    // through to the add/mute/tempo branches and do it immediately. I
    // can't watch for that moment, so doing it now is the opposite of
    // what was asked — say so and change nothing. The idioms that DO
    // mean now ("after all…", "once more…", "as soon as possible / you
    // can…") and plain commands must NOT match this guard.
    if (/^(once|after|as soon as)\b(?!\s+(all|more|again|possible|you can)\b)/.test(questionText)) {
        return "I can't wait for that moment or watch for it, so I haven't done it now and nothing was changed. When that moment comes, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Example mentions never mutate either: "for example, mute Vocals",
    // "e.g. set tempo to 130" and "an example would be to add delay…"
    // match no KB entry and none of the guards above, so they used to
    // fall through to the mute/add/tempo/pan/export branches and do the
    // thing being quoted as an illustration. Giving an example of a
    // command is not giving the command — answer, change nothing. The
    // verb must follow the example opener directly, so "for example's
    // sake, mute Vocals" and a trailing "mute Vocals, for example the
    // loud part" are still commands and must NOT match this guard.
    if (/^(for (example|instance)|e g|such as|an example( is| would be)?( to)?|example) ((you|i|we) )?(could |can |might |would )?(add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)) {
        return "That's an example, so I haven't done it and nothing was changed. If you want it done for real, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Hypothetical framing never mutates either: "let's say we mute
    // Vocals", "say you pan the Beat left", "pretend you add reverb…"
    // and "in theory, set tempo to 130" match no KB entry and none of
    // the guards above (the hypothetical guard needs "what if / if I /
    // suppose / imagine"), so they used to fall through to the
    // mute/add/pan/tempo branches and do the thing being imagined.
    // Imagining a change is not ordering it — answer, change nothing.
    // The verb must follow the framing directly, and bare "say mute
    // Vocals" (no subject) is still a command and must NOT match.
    if (/^((let s|let us) say|say (we|you|i)|pretend( (we|you|i))?( to)?|in theory|theoretically|in principle) ((we|you|i) )?(add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)) {
        return "That's hypothetical, so I haven't done it and nothing was changed. If you want it done for real, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Prohibitions never mutate either: "you must not mute Vocals", "you
    // shouldn't add reverb…", "you can't mute Vocals", "you are not
    // allowed to mute…", "it's forbidden to add reverb…" and "under no
    // circumstances mute Vocals" match no KB entry and none of the guards
    // above (the negation guard needs "don't / do not / never" at the
    // start), so they used to fall through to the mute/add/pan branches
    // and do the exact thing just forbidden. Being told something is not
    // allowed is the opposite of being told to do it — answer, change
    // nothing. The verb must follow the prohibition directly, so "you
    // must mute Vocals", "you should mute Vocals", "you can mute Vocals"
    // and a trailing "mute Vocals, you must not ask me first" are still
    // commands and must NOT match this guard.
    if (/^you (must|should|ought|can|could|may) ?(not|n t|t|never) (to )?(add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^you cannot (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^you (are|re) not (allowed|permitted) to (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^you (are|re) forbidden (to|from) (add|adding|put|putting|insert|inserting|give|giving|mute|muting|unmute|unmuting|solo|soloing|set|setting|pan|panning|apply|applying|rename|renaming|record|recording|play|playing|stop|stopping|export|exporting|save|saving|split|splitting|load|loading|open|opening|create|creating|start|starting|master|mastering)\b/.test(questionText)
        || /^(it is|it s) (forbidden|not allowed) to (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^under no circumstances (you )?(add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^no (adding|putting|inserting|giving|muting|unmuting|soloing|setting|panning|applying|renaming|recording|playing|stopping|exporting|saving|splitting|loading|opening|creating|starting|mastering)\b/.test(questionText)
        || /^(adding|putting|inserting|giving|muting|unmuting|soloing|setting|panning|applying|renaming|recording|playing|stopping|exporting|saving|splitting|loading|opening|creating|starting|mastering)\b.*\bis (forbidden|not allowed)$/.test(questionText)) {
        return "Understood — that's not allowed, so I haven't done it and nothing was changed. If you want something done, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Conditional clauses never mutate either: "if you mute Vocals the
    // chorus will sound empty", "unless you add reverb…", "in case you
    // pan the Beat left…" and "whenever you set tempo to 130…" match no
    // KB entry and none of the guards above (the hypothetical guard
    // needs "if I / if we", and the wh-guard only catches "when you…"),
    // so they used to fall through to the mute/add/pan/tempo branches
    // and do the thing being talked about as a condition. Stating a
    // condition is not ordering the change — answer, change nothing.
    // The verb must follow the subject directly, so "if you please
    // mute Vocals" and a trailing "mute Vocals when you are ready" are
    // still commands and must NOT match this guard.
    if (/^(if|unless|whenever|in case|provided( that)?|assuming|supposing) (you|i|we|he|she|they) (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)) {
        return "That's a condition, so I haven't done it and nothing was changed. If you want it done for real, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Notes / reminders to self never mutate now either: "remember to
    // mute Vocals", "note to self to add delay…" and "make a note to
    // export the song" match no KB entry and none of the guards above
    // (the deferred guard needs "remind me"), so they used to fall
    // through to the mute/add/tempo/pan/export branches and do it
    // immediately. Asking me to remember it for later is the opposite
    // of asking me to do it now, and I can't keep notes or reminders —
    // say so and change nothing. The verb must follow the note opener
    // directly, so "remember mute Vocals" (no "to", said for emphasis)
    // and plain commands are still commands and must NOT match.
    if (/^(please )?(remember to|reminder to|note to self( to)?|make a note( to)?|jot down|write down) (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)) {
        return "That's a note for later, and I can't keep notes or reminders — so I haven't done it now and nothing was changed. When you're ready, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Before / until sequencing never mutates now either: "before you add
    // reverb to Vocals check the level", "before the chorus mute Vocals"
    // and "wait until I finish then add reverb…" match no KB entry and
    // none of the guards above (the conditional-timing guard needs
    // "once / after / as soon as"), so they used to fall through to the
    // add/mute/tempo/pan/export branches and do it immediately, out of
    // the order just stated. I can't watch for that moment or sequence
    // steps, so doing it now is the opposite of what was asked — say so
    // and change nothing. A trailing "mute Vocals before the chorus" is
    // a command for now, and the idioms that DO mean now ("before you
    // ask…", "before I forget…", "before anything else…") must NOT match.
    if (/^(before|wait until|not until|until)\b(?!\s+(you ask|i forget|anything else|all else)\b).*\b(add|adding|put|putting|insert|inserting|give|giving|mute|muting|unmute|solo|unsolo|set|setting|pan|panning|apply|applying|rename|record|play|stop|export|exporting|save|saving|split|load|open|create|start|master)\b/.test(questionText)) {
        return "I can't sequence steps or wait for that moment, so I haven't done it now and nothing was changed. When you're ready for that step, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Quoted / attributed instructions never mutate either: "the manual
    // says mute Vocals", "it says to add delay…" and "according to the
    // guide add reverb…" match no KB entry and none of the guards above
    // (the reported-speech guard needs "said / told / asked" from a
    // person), so they used to fall through to the mute/add/tempo/pan/
    // export branches and do the thing being quoted. Reading me what a
    // text says is not commanding me — answer, change nothing, and let
    // the user command it themselves if they agree. The verb must follow
    // the attribution directly, so "the manual says nothing so mute
    // Vocals", a trailing "add reverb to Vocals according to the guide"
    // and bare "say mute Vocals" are still commands and must NOT match.
    if (/^(the|this|that) \w+ (says|said|say) (to )?(add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^it (says|said) (to )?(add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^according to (the |this |that )?\w+ (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)) {
        return "Got it — that's what it says, so I haven't changed anything. If you want it done, tell me yourself as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Habitual / preference statements never mutate either: "I always
    // mute Vocals", "we usually add reverb…", "I like to pan Vocals
    // left" and "every time I add delay…" match no KB entry and none of
    // the guards above, so they used to fall through to the mute/add/
    // pan/tempo branches and do it now. Describing your usual way of
    // working is not ordering this change — answer, change nothing.
    // The verb must follow the habit marker directly, so bare "always
    // mute Vocals", "I always want you to mute Vocals" and a trailing
    // "mute Vocals, I always do that" are still commands.
    if (/^(i|we) (always|usually|normally|typically|generally|often|sometimes) (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^(i|we) (like|love|prefer) to (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)
        || /^every time (i|we) (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)) {
        return "Noted — that's your usual way, so I haven't changed anything. If you want it done now, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
    }

    // Opinion / recommendation statements never mutate either: "it would
    // be better to mute Vocals", "better to add reverb…", "the best thing
    // is to pan Vocals left" and "it makes sense to set tempo to 130"
    // match no KB entry and none of the guards above, so they used to fall
    // through to the mute/add/pan/tempo branches and do the thing being
    // weighed up as a good idea. Saying something would be better is not
    // ordering it — answer, change nothing. The verb must follow the
    // opinion opener directly ("to <verb>"), so "better mute Vocals now",
    // "make it better, mute Vocals" and "it would be better if you mute
    // Vocals now" are still commands and must NOT match this guard.
    if (/^(i think )?(it (would|might|could|will) be (better|best|good|great|wise|smart|sensible)|it (is|s|was) (better|best|good)|better|(the )?(best|better) (thing|idea|option|move) is|a good idea is|it (would help|helps|makes sense)) to (add|put|insert|give|mute|unmute|solo|unsolo|set|pan|apply|rename|record|play|stop|export|save|split|load|open|create|start|master)\b/.test(questionText)) {
        return "Noted — that's an opinion, so I haven't changed anything. If you want it done now, tell me as a command, e.g. 'add reverb to Vocals' or 'mute the Beat', and I'll do it straight away."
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

    // --- Playhead ------------------------------------------------------------
    // "move the playhead to the right" used to fall through to the pan branch,
    // whose fallback regex matches any sentence ending in left/right — and
    // errored on a phantom track called "move the playhead". The playhead
    // lives in pulses: one bar is PPQN.Bar (4/4), one beat PPQN.Quarter.
    const playheadDir = text.match(/\b(?:playhead|cursor)\b[^.]*\b(left|right)\b/)
    if (playheadDir) {
        const step = playheadDir[1] === "left" ? -PPQN.Bar : PPQN.Bar
        const next = Math.max(0, engine.position.getValue() + step)
        engine.setPosition(next)
        return `Playhead moved one bar ${playheadDir[1]} — now at bar ${Math.floor(next / PPQN.Bar) + 1}.`
    }
    const playheadBar = text.match(/\b(?:move|go|jump|skip)\b[^.]*\bbar\s+(\d+)\b/) ??
        text.match(/\b(?:playhead|cursor)\b[^.]*\bbar\s+(\d+)\b/)
    if (playheadBar) {
        const bar = Math.max(1, parseInt(playheadBar[1], 10))
        engine.setPosition((bar - 1) * PPQN.Bar)
        return `Playhead moved to bar ${bar}.`
    }
    if (/\b(?:playhead|cursor)\b[^.]*\b(start|beginning)\b/.test(text)
        || /\b(?:back to|go to|rewind to|move to)\b[^.]*\b(?:the )?(start|beginning)\b/.test(text)) {
        engine.setPosition(0)
        return "Playhead back at the start (bar 1)."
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
        // "unmute all" is in the help text, so "all" is a real target: it used to
        // fall through to findUnit and fail with "I couldn't find a track
        // called 'all'". (cleanName strips "track", so "all tracks" and
        // "every track" arrive here as "all" and "every".)
        const targetText = cleanName(muteMatch[2])
        if (targetText === "all" || targetText === "everything" || targetText === "every") {
            const all = tracks(service)
            if (all.length === 0) {return "No tracks yet. Say 'add audio track' or 'open the song template' first."}
            project.editing.modify(() => {
                for (const unit of all) {
                    const box = unit.adapter.box
                    if (action === "mute") {box.mute.setValue(true)}
                    if (action === "unmute") {box.mute.setValue(false)}
                    if (action === "solo") {box.solo.setValue(true)}
                    if (action === "unsolo") {box.solo.setValue(false)}
                }
            })
            const verb = action === "mute" ? "muted" : action === "unmute" ? "unmuted"
                : action === "solo" ? "soloed" : "unsoloed"
            return `Done — all ${all.length} track${all.length === 1 ? "" : "s"} ${verb}.`
        }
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
        // "set volume to -6" names no track: the regex's target group catches
        // the verb itself ("set") or a filler ("the"), which used to fail
        // with "I couldn't find a track called 'set'". A bare verb/filler
        // means no target — fall through to the selected track, else the
        // only track, else "which track?". A real name still resolves first.
        const targetText = cleanName(normalize(volumeMatch[1]))
        const target = targetText === "" || ["set", "turn", "change", "adjust", "make"].includes(targetText)
            ? resolveTarget(service, Option.None)
            : resolveTarget(service, Option.wrap(volumeMatch[1]))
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
    if (panMatch) {
        // The fallback regex matches any sentence ending in left/right, so a
        // pan needs the word "pan" — or a target that is a real track ("Vocals
        // left"). Anything else falls through to the generic "I didn't
        // understand" instead of erroring on a phantom track name.
        const panWord = /\bpan\b/.test(text)
        let unit: Unit | undefined
        if (panWord) {
            const target = resolveTarget(service, Option.wrap(panMatch[1]))
            if (isDefined(target.error)) {return target.error}
            unit = target.unit as Unit
        } else {
            const found = findUnit(service, panMatch[1])
            if (found.nonEmpty()) {unit = found.unwrap()}
        }
        if (isDefined(unit)) {
            const pan = panMatch[2] === "left" ? -0.75 : panMatch[2] === "right" ? 0.75 : 0
            // box.panning stores a bipolar value (-1..+1, 0 = center) — write it directly.
            project.editing.modify(() => unit.adapter.box.panning.setValue(pan))
            return `'${unit.label}' panned ${panMatch[2] === "centre" ? "center" : panMatch[2]}.`
        }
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
        return listEffects(service, effectsOnMatch[1])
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
