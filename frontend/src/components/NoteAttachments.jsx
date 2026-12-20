import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';

import { deleteNoteAttachment, listNoteAttachments, uploadNoteFile } from '../api/notes.js';
import { DownloadIcon, FileTextIcon, TrashIcon } from './Icons.jsx';
import { createTranscript, getTranscriptForAttachment, transcribeTranscript, updateTranscript } from '../api/transcripts.js';
import { getErrorMessage } from '../utils/errors.js';

const ACCEPT =
  '.pdf,.docx,.xlsx,.pptx,.zip,.txt,.csv,.md,.json,.mp3,.m4a,.webm,.wav,.ogg,.mp4,image/jpeg,image/png,image/webp';
const RECORD_MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];

function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  return RECORD_MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported?.(type)) || '';
}

function AudioAttachmentExtras({ attachment }) {
  const [speed, setSpeed] = useState(1);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [transcript, setTranscript] = useState(null);
  const [content, setContent] = useState('');
  const [language, setLanguage] = useState('en');
  const [error, setError] = useState('');
  const audioRef = useRef(null);

  function applySpeed(next) {
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  }

  async function openTranscript() {
    setOpen((value) => !value);
    if (open) return;
    setLoading(true);
    setError('');
    try {
      const existing = await getTranscriptForAttachment(attachment.id);
      setTranscript(existing);
      setContent(existing?.content || '');
      setLanguage(existing?.language || 'en');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load the transcript'));
    } finally {
      setLoading(false);
    }
  }

  async function saveTranscript() {
    setSaving(true);
    setError('');
    try {
      let saved;
      if (transcript?.id) {
        saved = await updateTranscript(transcript.id, { content, language });
      } else {
        saved = await createTranscript({ attachment_id: attachment.id, title: attachment.name || 'Recording', language, content });
      }
      setTranscript(saved);
      toast.success('Transcript saved');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save the transcript'));
    } finally {
      setSaving(false);
    }
  }

  async function runTranscription() {
    if (!transcript?.id) {
      setError('Save the transcript first, then run transcription.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await transcribeTranscript(transcript.id, language);
      setTranscript(result);
      setContent(result.content || '');
      toast.success('Transcription finished');
    } catch (err) {
      setError(getErrorMessage(err, 'Transcription is unavailable'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="note-audio-extra">
      <audio ref={audioRef} controls src={`${attachment.url}?inline=1`} className="note-audio-player" />
      <div className="note-audio-controls">
        <span className="muted">Speed</span>
        {[1, 1.25, 1.5, 2].map((value) => (
          <button key={value} type="button" className={`ghost${speed === value ? ' is-active' : ''}`} onClick={() => applySpeed(value)}>{value}x</button>
        ))}
        <button type="button" className="ghost" onClick={openTranscript}>{open ? 'Hide transcript' : 'Transcript'}</button>
      </div>
      {open && (
        <div className="note-transcript">
          {loading ? <p className="muted">Loading transcript…</p> : (
            <>
              <div className="note-transcript__row">
                <label>Language
                  <input value={language} onChange={(event) => setLanguage(event.target.value)} maxLength={20} aria-label="Transcript language" placeholder="en, ur, ar…" />
                </label>
                <button type="button" className="ghost" disabled={saving} onClick={runTranscription}>Auto-transcribe</button>
                <button type="button" className="ghost" disabled={saving} onClick={saveTranscript}>{saving ? 'Saving…' : 'Save transcript'}</button>
              </div>
              {error && <p className="field-error" role="alert">{error}</p>}
              <textarea rows={4} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Type or edit the transcript here. Save first, then use Auto-transcribe when a provider is configured." aria-label={`Transcript for ${attachment.name || 'audio file'}`} />
              {transcript?.segments?.length > 0 && (
                <ul className="note-transcript__segments">
                  {transcript.segments.map((segment, index) => (
                    <li key={`${segment.start}-${index}`}>
                      <button type="button" className="link-btn" onClick={() => { if (audioRef.current) audioRef.current.currentTime = segment.start; }}>{Math.floor(segment.start / 60)}:{String(Math.floor(segment.start % 60)).padStart(2, '0')}</button>
                      {segment.speaker && <strong>{segment.speaker}: </strong>}
                      <span>{segment.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function NoteAttachments({ noteId }) {
  const [attachments, setAttachments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState('');
  const [recording, setRecording] = useState(false);
  const fileInputRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);

  useEffect(() => {
    if (!noteId) return undefined;
    let active = true;
    listNoteAttachments(noteId)
      .then((rows) => {
        if (active) setAttachments(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        // Attachment list is optional; the note itself still works.
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [noteId]);

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const attachment = await uploadNoteFile(noteId, file);
      setAttachments((rows) => [attachment, ...rows]);
      toast.success('File uploaded');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not upload this file.'));
    } finally {
      setUploading(false);
    }
  }


  async function startRecording() {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickRecorderMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data?.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecording(false);
        const type = recorder.mimeType || 'audio/webm';
        const extension = type.includes('mp4') ? 'm4a' : 'webm';
        const blob = new Blob(chunksRef.current, { type: type.split(';')[0] });
        chunksRef.current = [];
        if (!blob.size) {
          setError('No audio was captured.');
          return;
        }
        const file = new File([blob], `recording-${Date.now()}.${extension}`, { type: type.split(';')[0] });
        setUploading(true);
        try {
          const attachment = await uploadNoteFile(noteId, file);
          setAttachments((rows) => [attachment, ...rows]);
          toast.success('Recording attached');
        } catch (err) {
          setError(getErrorMessage(err, 'Could not upload the recording.'));
        } finally {
          setUploading(false);
        }
      };
      recorder.start();
      setRecording(true);
    } catch {
      setError('Microphone access was not available.');
    }
  }

  function stopRecording() {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
  }

  async function handleDelete(attachment) {
    setDeletingId(attachment.id);
    setError('');
    try {
      await deleteNoteAttachment(noteId, attachment.id);
      setAttachments((rows) => rows.filter((row) => row.id !== attachment.id));
      toast.success('File removed');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not remove this file.'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="card note-attachments" aria-label="Attachments">
      <div className="note-attachments__header">
        <div>
          <p className="eyebrow">Attachments</p>
          <p className="muted note-attachments__hint">
            PDF, Office, text, audio, video or images — up to 15 MB each.
          </p>
        </div>
        <button
          type="button"
          className="ghost"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          {uploading ? 'Uploading…' : 'Add file'}
        </button>
        <button
          type="button"
          className={recording ? 'ghost note-record-btn is-recording' : 'ghost note-record-btn'}
          disabled={uploading}
          onClick={recording ? stopRecording : startRecording}
          aria-pressed={recording}
        >
          {recording ? 'Stop recording' : 'Record audio'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          className="visually-hidden"
          aria-label="Choose file to upload"
          accept={ACCEPT}
          onChange={handleFileChange}
        />
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p className="muted">Loading files…</p>
      ) : attachments.length === 0 ? (
        <p className="muted">No files attached yet.</p>
      ) : (
        <ul className="note-attachments__list">
          {attachments.map((attachment) => (
            <li key={attachment.id} className="note-attachment">
              {attachment.category === 'audio' && <div className="note-attachment__audio"><AudioAttachmentExtras attachment={attachment} /></div>}
              <FileTextIcon size={18} />
              <div className="note-attachment__meta">
                <strong>{attachment.name || `Attachment ${attachment.id}`}</strong>
                <span className="muted">
                  {attachment.category} · {formatSize(attachment.sizeBytes)}
                </span>
              </div>
              <a
                className="note-attachment__download"
                href={attachment.url}
                download={attachment.name || undefined}
                aria-label={`Download ${attachment.name || `attachment ${attachment.id}`}`}
              >
                <DownloadIcon size={16} />
              </a>
              <button
                type="button"
                className="ghost note-attachment__delete"
                aria-label={`Delete ${attachment.name || `attachment ${attachment.id}`}`}
                disabled={deletingId !== null}
                onClick={() => handleDelete(attachment)}
              >
                {deletingId === attachment.id ? 'Removing…' : <TrashIcon size={16} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
