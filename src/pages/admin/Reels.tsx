import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { clearCache } from '../../lib/cache';
import { getReelPlaybackUrl, parseInstagramUrl } from '../../lib/instagram';
import { Plus, Trash2, X, Link2, ExternalLink, Upload } from 'lucide-react';
import { InstagramIcon } from '../../components/icons/InstagramIcon';

interface Reel {
  id: string;
  instagram_url: string;
  thumbnail_url: string;
  description: string;
}

interface InstagramImportResponse {
  shortcode: string;
  kind: 'reel' | 'p' | 'tv';
  canonicalUrl: string;
  title: string;
  caption: string;
  coverDataUrl: string | null;
  streamUrl: string;
  error?: string;
}

function dataUrlToFile(dataUrl: string, filename: string): File | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  const mime = match[1];
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], filename, { type: mime });
}

export default function Reels() {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [mode, setMode] = useState<'upload' | 'link'>('link');
  const [formData, setFormData] = useState({
    reel_url: '',
    thumbnail_url: '',
    description: '',
  });
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function fetchReels() {
      const { data, error } = await supabase.from('reels').select('*').order('created_at', { ascending: false });
      if (!error && data) {
        setReels(data);
      }
      setLoading(false);
    }
    void fetchReels();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    try {
      let finalVideoUrl = '';
      let finalThumbnailUrl = formData.thumbnail_url.trim();
      let finalDescription = formData.description.trim();

      if (mode === 'upload') {
        if (!videoFile) {
          alert('Please select a video file.');
          setSaving(false);
          return;
        }
        const videoExt = videoFile.name.split('.').pop() || 'mp4';
        const videoName = `reel-video-${Date.now()}.${videoExt}`;
        const { error: videoError } = await supabase.storage.from('reels-videos').upload(videoName, videoFile);
        if (videoError) {
          throw new Error(`Storage Error: ${videoError.message}. Make sure the reels-videos bucket has upload RLS policies.`);
        }
        const { data: videoData } = supabase.storage.from('reels-videos').getPublicUrl(videoName);
        finalVideoUrl = videoData.publicUrl;
      } else {
        const cleanUrl = formData.reel_url.trim();
        if (!cleanUrl) {
          alert('Please enter an Instagram Reel or video URL.');
          setSaving(false);
          return;
        }
        try {
          const parsed = new URL(cleanUrl);
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            alert('Please enter a valid http(s) link.');
            setSaving(false);
            return;
          }
        } catch {
          alert('Please enter a valid URL starting with https://');
          setSaving(false);
          return;
        }

        const parsedIg = parseInstagramUrl(cleanUrl);
        if (parsedIg) {
          const metaRes = await fetch('/api/instagram-reel', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: parsedIg.canonicalUrl }),
          });
          const meta = (await metaRes.json().catch(() => ({}))) as InstagramImportResponse;

          if (!metaRes.ok || !meta.streamUrl) {
            throw new Error(
              meta.error || 'Could not extract video from this Instagram link. Make sure it is a public reel.'
            );
          }

          if (!finalDescription && meta.title) {
            finalDescription = meta.title;
          }

          // Upload cover thumbnail to Supabase Storage if available and user didn't provide one
          if (!finalThumbnailUrl && meta.coverDataUrl) {
            const coverFile = dataUrlToFile(meta.coverDataUrl, `reel-cover-${parsedIg.shortcode}-${Date.now()}.jpg`);
            if (coverFile) {
              const { error: coverErr } = await supabase.storage
                .from('reels-videos')
                .upload(coverFile.name, coverFile);
              if (!coverErr) {
                const { data: coverPublic } = supabase.storage.from('reels-videos').getPublicUrl(coverFile.name);
                finalThumbnailUrl = coverPublic.publicUrl;
              }
            }
          }

          // Try downloading MP4 bytes and persisting to Supabase Storage so it never expires
          try {
            const dlRes = await fetch(`${meta.streamUrl}&download=1`);
            if (dlRes.ok) {
              const blob = await dlRes.blob();
              if (blob.size > 0) {
                const mp4Name = `reel-video-${parsedIg.shortcode}-${Date.now()}.mp4`;
                const mp4File = new File([blob], mp4Name, { type: 'video/mp4' });
                const { error: uploadErr } = await supabase.storage
                  .from('reels-videos')
                  .upload(mp4Name, mp4File);
                if (!uploadErr) {
                  const { data: storedVideo } = supabase.storage.from('reels-videos').getPublicUrl(mp4Name);
                  finalVideoUrl = storedVideo.publicUrl;
                }
              }
            }
          } catch {
            // Fall back to stream proxy route below
          }

          if (!finalVideoUrl) {
            finalVideoUrl = meta.streamUrl;
          }
        } else {
          finalVideoUrl = cleanUrl;
        }
      }

      const { data, error } = await supabase
        .from('reels')
        .insert([
          {
            instagram_url: finalVideoUrl,
            thumbnail_url: finalThumbnailUrl,
            description: finalDescription,
          },
        ])
        .select();

      if (error) throw new Error(`Database Error: ${error.message}`);

      if (data && data[0]) {
        setReels([data[0], ...reels]);
        clearCache('home_reels');
        setShowModal(false);
        setFormData({ reel_url: '', thumbnail_url: '', description: '' });
        setVideoFile(null);
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to save reel.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this reel?')) return;
    const { error } = await supabase.from('reels').delete().eq('id', id);
    if (!error) {
      setReels(reels.filter((r) => r.id !== id));
      clearCache('home_reels');
    } else {
      alert(error.message);
    }
  };

  return (
    <div className="max-w-4xl">
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-3xl font-serif font-bold text-plum-950 flex items-center gap-3">
            <InstagramIcon className="w-8 h-8 text-primary" /> Reels
          </h1>
          <p className="text-sm text-plum-900/60 mt-1">
            Add direct video links (.mp4 / CDN) or upload MP4 files to play inline inside your website.
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="px-6 py-2.5 bg-primary text-white font-bold rounded-xl hover:bg-primary-hover transition-colors flex items-center gap-2"
        >
          <Plus className="w-5 h-5" /> Add Reel
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
        {loading ? (
          <div className="col-span-full p-8 text-center text-plum-900/60">Loading reels...</div>
        ) : reels.length === 0 ? (
          <div className="col-span-full p-8 text-center text-plum-900/60 bg-white rounded-2xl border border-lavender-100">
            No reels found. Add one to show on the homepage.
          </div>
        ) : (
          reels.map((reel) => {
            const playbackUrl = getReelPlaybackUrl(reel.instagram_url);
            return (
              <div key={reel.id} className="bg-white rounded-2xl border border-lavender-100 overflow-hidden shadow-sm group">
                <div className="aspect-[9/16] relative bg-lavender-50 overflow-hidden">
                  <video
                    src={playbackUrl.includes('#') ? playbackUrl : `${playbackUrl}#t=0.001`}
                    poster={reel.thumbnail_url || undefined}
                    preload="metadata"
                    playsInline
                    className="w-full h-full object-cover"
                  ></video>
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                    <a
                      href={reel.instagram_url}
                      target="_blank"
                      rel="noreferrer"
                      className="p-3 bg-white text-plum-950 rounded-full hover:bg-lavender-50 transition-colors"
                      title="Open reel link"
                    >
                      <ExternalLink className="w-5 h-5" />
                    </a>
                    <button
                      onClick={() => void handleDelete(reel.id)}
                      className="p-3 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors"
                      title="Delete reel"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                <div className="p-4">
                  <p className="text-xs text-plum-900/60 mb-2 truncate" title={reel.instagram_url}>
                    {reel.instagram_url}
                  </p>
                  <p className="text-sm font-medium text-plum-950 line-clamp-2">
                    {reel.description || 'No description'}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg p-6">
            <div className="flex justify-between items-center mb-5">
              <h2 className="text-xl font-bold text-plum-950">Add New Reel</h2>
              <button onClick={() => setShowModal(false)} className="p-2 hover:bg-lavender-50 rounded-full">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-lavender-50 rounded-xl mb-5">
              <button
                type="button"
                onClick={() => setMode('link')}
                className={`py-2 px-3 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                  mode === 'link' ? 'bg-white text-plum-950 shadow-xs' : 'text-plum-900/60 hover:text-plum-950'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" /> Paste Video Link
              </button>
              <button
                type="button"
                onClick={() => setMode('upload')}
                className={`py-2 px-3 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                  mode === 'upload' ? 'bg-white text-plum-950 shadow-xs' : 'text-plum-900/60 hover:text-plum-950'
                }`}
              >
                <Upload className="w-3.5 h-3.5" /> Upload MP4
              </button>
            </div>

            <form onSubmit={handleAdd} className="space-y-4">
              {mode === 'link' ? (
                <div>
                  <label className="block text-sm font-bold text-plum-950 mb-2">Instagram Reel or Direct Video URL</label>
                  <div className="relative">
                    <Link2 className="w-4 h-4 text-plum-900/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="url"
                      required
                      value={formData.reel_url}
                      onChange={(e) => setFormData({ ...formData, reel_url: e.target.value })}
                      placeholder="https://www.instagram.com/reel/... or https://.../video.mp4"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-lavender-200 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-sm"
                    />
                  </div>
                  <p className="text-xs text-plum-900/60 mt-1.5">
                    Paste any Instagram Reel link or direct video URL — it will play inline inside the 9:16 player on your website.
                  </p>
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-bold text-plum-950 mb-2">Video File (.mp4)</label>
                  <input
                    type="file"
                    required
                    accept="video/*"
                    onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                    className="w-full px-4 py-2 text-sm text-plum-900 border border-lavender-200 rounded-xl cursor-pointer file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-bold file:bg-primary file:text-white hover:file:bg-primary-hover"
                  />
                  <p className="text-xs text-plum-900/60 mt-2">
                    Uploads directly to your store so it plays inline in the 9:16 video player.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-sm font-bold text-plum-950 mb-2">Thumbnail Image URL (Optional)</label>
                <input
                  type="url"
                  value={formData.thumbnail_url}
                  onChange={(e) => setFormData({ ...formData, thumbnail_url: e.target.value })}
                  placeholder="https://... (optional)"
                  className="w-full px-4 py-2.5 rounded-xl border border-lavender-200 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-plum-950 mb-2">Description (Optional)</label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Short caption..."
                  className="w-full px-4 py-2.5 rounded-xl border border-lavender-200 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-sm"
                ></textarea>
              </div>

              <div className="pt-4 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-6 py-2.5 rounded-xl font-bold text-plum-900 hover:bg-lavender-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-8 py-2.5 bg-primary text-white font-bold rounded-xl hover:bg-primary-hover transition-colors disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Reel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
