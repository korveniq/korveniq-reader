import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
export const speechSupported = !!synth && typeof SpeechSynthesisUtterance !== 'undefined';

export function useVoices() {
  const [voices, setVoices] = useState([]);
  useEffect(() => {
    if (!speechSupported) return undefined;
    const load = () => setVoices(synth.getVoices());
    load();
    synth.addEventListener('voiceschanged', load);
    return () => synth.removeEventListener('voiceschanged', load);
  }, []);
  return voices;
}

/**
 * Unified speech player supporting both native browser Web Speech API
 * and server-side studio TTS providers (OpenAI / ElevenLabs / Yandex).
 */
export function useSpeech({
  sentences,
  lang,
  rate,
  voiceURI,
  provider = 'browser',
  serverVoice,
  onFinished
}) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const tokenRef = useRef(0);
  const utterRef = useRef(null);
  const audioRef = useRef(null);
  const live = useRef({});
  live.current = { sentences, lang, rate, voiceURI, provider, serverVoice, onFinished };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      tokenRef.current += 1;
      if (speechSupported) synth?.cancel();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    };
  }, []);

  const stopAllMedia = () => {
    tokenRef.current += 1;
    if (speechSupported) synth?.cancel();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  const speakSentence = async (i) => {
    const { sentences: list, lang: l, rate: r, voiceURI: uri, provider: prov, serverVoice: sVoice, onFinished: done } = live.current;
    stopAllMedia();
    const myToken = ++tokenRef.current;

    if (i >= list.length) {
      setPlaying(false);
      if (done) done();
      return;
    }

    setError('');
    setIndex(i);
    setPlaying(true);
    const currentText = list[i];

    // 1) External Server TTS (OpenAI, ElevenLabs, Yandex)
    if (prov && prov !== 'browser') {
      try {
        const audioUrl = await api.synthesizeTts({
          provider: prov,
          text: currentText,
          lang: l,
          voice: sVoice,
          speed: r
        });

        if (tokenRef.current !== myToken) return;

        const audio = new Audio(audioUrl);
        audio.playbackRate = 1.0; // speed already handled by provider or playbackRate
        audioRef.current = audio;

        audio.onended = () => {
          if (tokenRef.current === myToken) {
            speakSentence(i + 1);
          }
        };
        audio.onerror = (e) => {
          if (tokenRef.current !== myToken) return;
          console.error('Audio playback error', e);
          setPlaying(false);
          setError('External audio stream error. Fallback to browser voice.');
        };

        await audio.play();
      } catch (err) {
        if (tokenRef.current !== myToken) return;
        console.error('Server TTS error:', err);
        setPlaying(false);
        setError(err.message || 'Server TTS error. You can switch to Browser voice.');
      }
      return;
    }

    // 2) Native Browser SpeechSynthesis
    if (!speechSupported) {
      setPlaying(false);
      setError('Web Speech API is not supported in this browser.');
      return;
    }

    const u = new SpeechSynthesisUtterance(currentText);
    u.lang = l === 'ru' ? 'ru-RU' : 'en-US';
    const voice = synth.getVoices().find((v) => v.voiceURI === uri);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    u.rate = r;
    u.onend = () => {
      if (tokenRef.current === myToken) {
        speakSentence(i + 1);
      }
    };
    u.onerror = (e) => {
      if (tokenRef.current !== myToken) return;
      if (e.error === 'interrupted' || e.error === 'canceled') return;
      setPlaying(false);
      setError(e.error === 'not-allowed'
        ? 'Audio blocked by browser. Please tap Play again.'
        : `Speech error: ${e.error}`);
    };
    utterRef.current = u;
    synth.speak(u);
  };

  const playFrom = useCallback((i) => speakSentence(Math.max(0, i)), []);
  const pause = useCallback(() => {
    stopAllMedia();
    setPlaying(false);
  }, []);
  const stop = useCallback(() => {
    stopAllMedia();
    setPlaying(false);
    setIndex(0);
  }, []);
  const seek = useCallback((i) => {
    const max = Math.max(0, live.current.sentences.length - 1);
    const n = Math.min(Math.max(0, i), max);
    setIndex(n);
    return n;
  }, []);

  return { index, playing, error, playFrom, pause, stop, seek, setIndex };
}
