import fetch from 'node-fetch';
import FormData from 'form-data';
import * as fs from 'fs';

export class SpeechService {
  /**
   * Transcribes an audio file via Groq Whisper API and deletes the temp file on complete.
   */
  public async transcribe(filePath: string, apiKey: string): Promise<string> {
    if (!fs.existsSync(filePath)) {
      throw new Error(`Audio file not found at path: ${filePath}`);
    }

    if (!apiKey) {
      throw new Error('Groq API Key is not set.');
    }

    try {
      const form = new FormData();
      form.append('file', fs.createReadStream(filePath), {
        filename: 'audio.webm',
        contentType: 'audio/webm',
      });
      form.append('model', 'whisper-large-v3-turbo');
      form.append('response_format', 'text');

      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          ...form.getHeaders()
        },
        body: form as any // Cast to any to align Node fetch and FormData types
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error?.message || `Whisper transcription error (Status: ${res.status})`);
      }

      const text = await res.text();
      return text.trim();
    } catch (err: any) {
      console.error('SpeechService Transcribe Error:', err);
      throw new Error(err.message || 'Speech transcription failed.');
    } finally {
      // Clean up the temp file
      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch (cleanupErr) {
        console.error('SpeechService: Failed to clean up temporary audio file:', cleanupErr);
      }
    }
  }
}
