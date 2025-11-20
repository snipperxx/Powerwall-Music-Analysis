// Audio Notes System - Advanced Chill Tones Edition
class AudioNotes {
    constructor() {
        this.audioContext = null;
        this.lastPlayTime = 0;
        this.minTimeBetweenNotes = 110; // Slightly longer to let sounds breathe
        this.lastMousePos = { x: 0, y: 0 };
        this.mouseSpeed = 0;
        
        // Musical scales
        const C4 = 261.63;
        this.scales = {
            major: [C4, C4*9/8, C4*5/4, C4*4/3, C4*3/2, C4*5/3, C4*15/8, C4*2],
            minor: [C4, C4*9/8, C4*6/5, C4*4/3, C4*3/2, C4*8/5, C4*9/5, C4*2],
            pentatonic: [C4, C4*9/8, C4*5/4, C4*3/2, C4*5/3, C4*2*2],
            phrygian: [C4, C4*16/15, C4*6/5, C4*4/3, C4*3/2, C4*8/5, C4*9/5, C4*2],
            'whole-tone': [C4, C4*9/8, C4*5/4, C4*Math.sqrt(2), C4*3/2*1.05, C4*5/3*1.05, C4*2],
            octatonic: [C4, C4*9/8, C4*6/5, C4*4/3, C4*7/5, C4*8/5, C4*11/6, C4*2]
        };
        this.notes = this.scales.major;
        
        this.isInVisual = false;
        this.currentSoundType = 'pureSine';
        
        this.init();
    }

    init() {
        const initAudio = () => {
            if (!this.audioContext) {
                this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            }
        };
        document.addEventListener('click', initAudio, { once: true });
        document.addEventListener('mousemove', initAudio, { once: true });

        document.addEventListener('mousemove', (e) => {
            this.calculateMouseSpeed(e);
            this.playNoteBasedOnSpeed();
        });

        const visualElements = document.querySelectorAll('.visual-placeholder');
        visualElements.forEach(el => {
            el.addEventListener('mouseenter', () => {
                this.isInVisual = true;
                const scaleName = el.dataset.scale || 'major';
                const soundType = el.dataset.sound || 'pureSine';
                
                this.notes = this.scales[scaleName] || this.scales.major;
                this.currentSoundType = soundType;
            });
            el.addEventListener('mouseleave', () => {
                this.isInVisual = false;
            });
        });
    }

    calculateMouseSpeed(e) {
        const dx = e.clientX - this.lastMousePos.x;
        const dy = e.clientY - this.lastMousePos.y;
        this.mouseSpeed = Math.sqrt(dx * dx + dy * dy);
        this.lastMousePos = { x: e.clientX, y: e.clientY };
    }

    playNoteBasedOnSpeed() {
        if (!this.audioContext || !this.isInVisual) return;

        const now = Date.now();
        if (now - this.lastPlayTime < this.minTimeBetweenNotes) return;
        
        if (this.mouseSpeed > 5 && this.mouseSpeed < 100) {
            const noteIndex = Math.floor((this.mouseSpeed / 100) * this.notes.length);
            const frequency = this.notes[Math.min(noteIndex, this.notes.length - 1)];
            
            this.playNote(frequency, this.currentSoundType);
            this.lastPlayTime = now;
        }
    }

    playNote(frequency, type = 'pureSine') {
        if (!this.audioContext) return;

        const now = this.audioContext.currentTime;
        const noteDuration = 2.5;

        const gainNode = this.audioContext.createGain();
        gainNode.connect(this.audioContext.destination);
        gainNode.gain.setValueAtTime(0, now);
        gainNode.gain.linearRampToValueAtTime(0.12, now + 0.08); // Even softer attack
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + noteDuration);

        let nodesToStop = [];

        switch (type) {
            case 'chorusPad': { // NEW sound for Feature 2. Wide and moving.
                const osc1 = this.audioContext.createOscillator();
                osc1.type = 'sawtooth';
                osc1.frequency.value = frequency * 0.997; // Detuned

                const osc2 = this.audioContext.createOscillator();
                osc2.type = 'sawtooth';
                osc2.frequency.value = frequency * 1.003; // Detuned

                const filter = this.audioContext.createBiquadFilter();
                filter.type = 'lowpass';
                filter.frequency.value = 800; // Cut off harsh highs
                filter.Q.value = 8;
                
                osc1.connect(filter);
                osc2.connect(filter);
                filter.connect(gainNode);
                nodesToStop.push(osc1, osc2);
                break;
            }

            case 'echoPluck': { // NEW sound for Feature 3. Percussive and spacious.
                const osc = this.audioContext.createOscillator();
                osc.type = 'sine';
                osc.frequency.value = frequency;

                const delay = this.audioContext.createDelay(1.0);
                delay.delayTime.value = 0.3;

                const feedback = this.audioContext.createGain();
                feedback.gain.value = 0.4;

                delay.connect(feedback);
                feedback.connect(delay);

                osc.connect(gainNode);
                gainNode.connect(delay); // Send main sound to delay line
                delay.connect(gainNode); // Send delayed sound back to output

                // Short envelope for the oscillator itself to make it a pluck
                const pluckEnv = this.audioContext.createGain();
                pluckEnv.gain.setValueAtTime(1.0, now);
                pluckEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
                osc.connect(pluckEnv);
                pluckEnv.connect(gainNode);

                nodesToStop.push(osc);
                break;
            }
            
            case 'lofiTexture': { // NEW sound for Feature 5. Atmospheric and grainy.
                const osc = this.audioContext.createOscillator();
                osc.type = 'sine';
                osc.frequency.value = frequency;

                const noise = this.audioContext.createBufferSource();
                const bufferSize = this.audioContext.sampleRate * 2;
                const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < bufferSize; i++) {
                    data[i] = Math.random() * 2 - 1;
                }
                noise.buffer = buffer;
                noise.loop = true;

                const noiseFilter = this.audioContext.createBiquadFilter();
                noiseFilter.type = 'lowpass';
                noiseFilter.frequency.value = 400;

                const noiseGain = this.audioContext.createGain();
                noiseGain.gain.value = 0.05; // very quiet

                noise.connect(noiseFilter);
                noiseFilter.connect(noiseGain);
                noiseGain.connect(gainNode);

                osc.connect(gainNode);
                nodesToStop.push(osc, noise);
                break;
            }
                
            // These sounds were already quite distinct and chill
            case 'rhodesFM':
            case 'ambientSweep':
            case 'pureSine':
            default: {
                 if (type === 'rhodesFM') {
                    const carrier = this.audioContext.createOscillator();
                    carrier.type = 'sine'; carrier.frequency.value = frequency;
                    const modulator = this.audioContext.createOscillator();
                    modulator.type = 'sine'; modulator.frequency.value = frequency * 0.501;
                    const modulatorGain = this.audioContext.createGain();
                    modulatorGain.gain.setValueAtTime(frequency * 0.3, now);
                    modulatorGain.gain.exponentialRampToValueAtTime(frequency * 0.01, now + 0.5);
                    modulator.connect(modulatorGain); modulatorGain.connect(carrier.frequency); carrier.connect(gainNode);
                    nodesToStop.push(carrier, modulator);
                } else if (type === 'ambientSweep') {
                    const osc1 = this.audioContext.createOscillator();
                    osc1.type = 'sine'; osc1.frequency.value = frequency * 0.998;
                    const osc2 = this.audioContext.createOscillator();
                    osc2.type = 'sine'; osc2.frequency.value = frequency * 1.002;
                    osc1.connect(gainNode); osc2.connect(gainNode);
                    nodesToStop.push(osc1, osc2);
                } else { // pureSine
                    const oscillator = this.audioContext.createOscillator();
                    oscillator.type = 'sine';
                    oscillator.frequency.value = frequency;
                    oscillator.connect(gainNode);
                    nodesToStop.push(oscillator);
                }
                break;
            }
        }

        nodesToStop.forEach(node => {
            node.start(now);
            node.stop(now + noteDuration);
        });
    }
}

if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', () => new AudioNotes()); } else { new AudioNotes(); }