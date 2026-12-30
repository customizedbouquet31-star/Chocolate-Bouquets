import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { clearCache } from '../../lib/cache';
import { Plus, Trash2, X, Link2, ExternalLink } from 'lucide-react';
import { InstagramIcon } from '../../components/icons/InstagramIcon';

interface Reel {
  id: string;
  instagram_url: string;
  thumbnail_url: string;
  description: string;
}

function isDirectVideoUrl(url: string): boolean {
  const clean = url.split('?')[0].toLowerCase();
  return clean.includes('supabase.co') || clean.endsWith('.mp4') || clean.endsWith('.webm') || clean.endsWith('.mov');
}

export default function Reels() {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    reel_url: '',
    thumbnail_url: '',
    description: '',
  });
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
    const cleanUrl = formData.reel_url.trim();
    if (!cleanUrl) {
      alert('Please enter a reel or video link.');
      return;
    }

    try {
      const parsed = new URL(cleanUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        alert('Please enter a valid http(s) link.');
        return;
      }
    } catch {
      alert('Please enter a valid URL starting with https://');
      return;
    }

    setSaving(true);

    try {
      const { data, error } = await supabase
        .from('reels')
        .insert([
          {
            instagram_url: cleanUrl,
            thumbnail_url: formData.thumbnail_url.trim(),
            description: formData.description.trim(),
          },
        ])
        .select();

      if (error) throw new Error(`Database Error: ${error.message}`);

      if (data && data[0]) {
        setReels([data[0], ...reels]);
        clearCache('home_reels');
        setShowModal(false);
        setFormData({ reel_url: '', thumbnail_url: '', description: '' });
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
            Add reels directly using their link — displayed in clean 9:16 frames on the homepage.
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="px-6 py-2.5 bg-primary text-white font-bold rounded-xl hover:bg-primary-hover transition-colors flex items-center gap-2"
        >
          <Plus className="w-5 h-5" /> Add Reel Link
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
        {loading ? (
          <div className="col-span-full p-8 text-center text-plum-900/60">Loading reels...</div>
        ) : reels.length === 0 ? (
          <div className="col-span-full p-8 text-center text-plum-900/60 bg-white rounded-2xl border border-lavender-100">
            No reels found. Add one using a link to show on the homepage.
          </div>
        ) : (
          reels.map((reel) => (
            <div key={reel.id} className="bg-white rounded-2xl border border-lavender-100 overflow-hidden shadow-sm group">
              <div className="aspect-[9/16] relative bg-lavender-50">
                {isDirectVideoUrl(reel.instagram_url) ? (
                  <video
                    src={reel.instagram_url.includes('#') ? reel.instagram_url : `${reel.instagram_url}#t=0.001`}
                    preload="metadata"
                    playsInline
                    className="w-full h-full object-cover"
                  ></video>
                ) : (
                  <img
                    src={reel.thumbnail_url || '/logo.png'}
                    alt={reel.description || 'Reel thumbnail'}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '/logo.png';
                    }}
                  />
                )}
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
          ))
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg p-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-plum-950">Add Reel by Link</h2>
              <button onClick={() => setShowModal(false)} className="p-2 hover:bg-lavender-50 rounded-full">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAdd} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-plum-950 mb-2">Reel / Video URL</label>
                <div className="relative">
                  <Link2 className="w-4 h-4 text-plum-900/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    required
                    value={formData.reel_url}
                    onChange={(e) => setFormData({ ...formData, reel_url: e.target.value })}
                    placeholder="https://www.instagram.com/reel/... or direct .mp4 URL"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-lavender-200 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-sm"
                  />
                </div>
                <p className="text-xs text-plum-900/60 mt-1.5">
                  Paste an Instagram Reel link or a direct video link (.mp4/.webm). Displayed in a clean 9:16 card frame without Instagram embed chrome.
                </p>
              </div>

              <div>
                <label className="block text-sm font-bold text-plum-950 mb-2">Thumbnail Image URL (Optional)</label>
                <input
                  type="url"
                  value={formData.thumbnail_url}
                  onChange={(e) => setFormData({ ...formData, thumbnail_url: e.target.value })}
                  placeholder="https://... (uses brand logo if left blank)"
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
