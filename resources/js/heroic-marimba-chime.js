(function (global) {
    "use strict";

    function playHeroicMarimbaChime() {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) {
            console.warn("The Heroic Marimba Chime is not supported in this browser.");
            return;
        }

        const ctx = new AudioCtx();
        const scale = 1.25;
        const masterGain = ctx.createGain();
        masterGain.gain.value = 0.35;

        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 1400;
        filter.connect(masterGain);

        const delay = ctx.createDelay();
        delay.delayTime.value = 0.24 * scale;
        const feedback = ctx.createGain();
        feedback.gain.value = 0.24;
        const wet = ctx.createGain();
        wet.gain.value = 0.20;

        filter.connect(delay);
        delay.connect(feedback);
        feedback.connect(delay);
        delay.connect(wet);
        wet.connect(masterGain);
        masterGain.connect(ctx.destination);

        const notes = [
            { freq: 261.63, time: 0.00, dur: 0.55, gain: 0.85 },
            { freq: 392.00, time: 0.24, dur: 0.55, gain: 0.90 },
            { freq: 329.63, time: 0.48, dur: 0.45, gain: 0.82 },
            { freq: 349.23, time: 0.66, dur: 0.50, gain: 0.86 },
            { freq: 392.00, time: 0.88, dur: 1.90, gain: 1.00 }
        ];

        function scheduleNotes() {
            const now = ctx.currentTime + 0.02;
            notes.forEach((note, index) => {
                const start = now + note.time * scale;
                const dur = note.dur * scale;
                const stop = start + dur;

                const bodyOsc = ctx.createOscillator();
                const bodyGain = ctx.createGain();
                bodyOsc.type = "sine";
                bodyOsc.frequency.setValueAtTime(note.freq, start);
                bodyGain.gain.setValueAtTime(0.0001, start);
                bodyGain.gain.linearRampToValueAtTime(note.gain, start + 0.008);
                bodyGain.gain.exponentialRampToValueAtTime(0.0001, stop);
                bodyOsc.connect(bodyGain);
                bodyGain.connect(filter);
                bodyOsc.start(start);
                bodyOsc.stop(stop + 0.05);

                const harmOsc = ctx.createOscillator();
                const harmGain = ctx.createGain();
                harmOsc.type = "sine";
                harmOsc.frequency.setValueAtTime(note.freq * 4, start);
                harmGain.gain.setValueAtTime(0.0001, start);
                harmGain.gain.linearRampToValueAtTime(note.gain * 0.14, start + 0.006);
                harmGain.gain.exponentialRampToValueAtTime(0.0001, start + dur * 0.55);
                harmOsc.connect(harmGain);
                harmGain.connect(filter);
                harmOsc.start(start);
                harmOsc.stop(stop + 0.05);

                if (index === 0 || index === notes.length - 1) {
                    const bassOsc = ctx.createOscillator();
                    const bassGain = ctx.createGain();
                    const bassDur = index === 0 ? dur * 1.6 : dur * 1.15;
                    bassOsc.type = "sine";
                    bassOsc.frequency.setValueAtTime(130.81, start);
                    bassGain.gain.setValueAtTime(0.0001, start);
                    bassGain.gain.linearRampToValueAtTime(0.42, start + 0.06);
                    bassGain.gain.exponentialRampToValueAtTime(0.0001, start + bassDur);
                    bassOsc.connect(bassGain);
                    bassGain.connect(filter);
                    bassOsc.start(start);
                    bassOsc.stop(start + bassDur + 0.05);
                }
            });

            global.setTimeout(function () {
                if (ctx.state !== "closed") {
                    ctx.close().catch(function (error) {
                        console.warn("Could not close the Heroic Marimba audio context.", error);
                    });
                }
            }, 4300);
        }

        if (ctx.state === "suspended") {
            ctx.resume().then(scheduleNotes).catch(function (error) {
                console.warn("Could not resume the Heroic Marimba audio context.", error);
                ctx.close().catch(function (closeError) {
                    console.warn("Could not close the Heroic Marimba audio context.", closeError);
                });
            });
        } else {
            scheduleNotes();
        }
    }

    global.playHeroicMarimbaChime = playHeroicMarimbaChime;

    let playedOnOpen = false;
    function playOnFirstInteraction() {
        if (playedOnOpen) return;
        playedOnOpen = true;
        document.removeEventListener("pointerdown", playOnFirstInteraction, true);
        document.removeEventListener("keydown", playOnFirstInteraction, true);
        playHeroicMarimbaChime();
    }

    document.addEventListener("pointerdown", playOnFirstInteraction, true);
    document.addEventListener("keydown", playOnFirstInteraction, true);
})(window);
