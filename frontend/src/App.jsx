import { useState, useEffect, useCallback } from 'react'

const API = ''  // relative, routed through nginx

export default function App() {
    // ── Health ─────────────────────────────────────────────────────
    const [health, setHealth] = useState(null)

    useEffect(() => {
        fetch(`${API}/api/health`)
            .then(r => r.json())
            .then(d => setHealth(d.status === 'ok' ? 'ok' : 'err'))
            .catch(() => setHealth('err'))
    }, [])

    return (
        <div className="app">
            <header className="header">
                <div className="header-logo">⬡</div>
                <h1>Connect the <span>Dots</span></h1>
                <span className="header-badge">Infrastructure Dashboard</span>
            </header>

            <div className="status-bar">
                <span className={`dot ${health === 'ok' ? 'ok' : health === 'err' ? 'err' : ''}`} />
                <span>
                    {health === null ? 'Checking system health…' : health === 'ok' ? 'All systems operational' : 'Backend unreachable'}
                </span>
            </div>

            <div className="panels">
                <MetadataForm />
                <FilePanel />
                <MetadataTable />
            </div>
        </div>
    )
}

// ── Metadata Form ───────────────────────────────────────────────
function MetadataForm() {
    const [form, setForm] = useState({ title: '', description: '', filePath: '' })
    const [status, setStatus] = useState(null)
    const [loading, setLoading] = useState(false)

    const handleSubmit = async e => {
        e.preventDefault()
        setLoading(true); setStatus(null)
        try {
            const res = await fetch(`${API}/api/metadata`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(form),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Request failed')
            setStatus({ type: 'success', msg: `Saved: "${data.title}"` })
            setForm({ title: '', description: '', filePath: '' })
            window.dispatchEvent(new Event('metadata-updated'))
        } catch (err) {
            setStatus({ type: 'error', msg: err.message })
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="panel">
            <div className="panel-title">📋 Store Metadata</div>
            <form onSubmit={handleSubmit}>
                <div className="field">
                    <label htmlFor="meta-title">Title</label>
                    <input id="meta-title" type="text" value={form.title}
                        onChange={e => setForm(p => ({ ...p, title: e.target.value }))} required />
                </div>
                <div className="field">
                    <label htmlFor="meta-desc">Description</label>
                    <textarea id="meta-desc" value={form.description}
                        onChange={e => setForm(p => ({ ...p, description: e.target.value }))} required />
                </div>
                <div className="field">
                    <label htmlFor="meta-fp">File Path</label>
                    <input id="meta-fp" type="text" placeholder="/files/example.txt" value={form.filePath}
                        onChange={e => setForm(p => ({ ...p, filePath: e.target.value }))} required />
                </div>
                <button type="submit" disabled={loading}>
                    {loading && <span className="spinner" />}
                    {loading ? 'Saving…' : 'Save Metadata'}
                </button>
            </form>
            {status && <div className={`alert ${status.type}`}>{status.msg}</div>}
        </div>
    )
}

// ── File Panel ──────────────────────────────────────────────────
function FilePanel() {
    const [file, setFile] = useState(null)
    const [uploadStatus, setUploadStatus] = useState(null)
    const [uploadLoading, setUploadLoading] = useState(false)
    const [dlName, setDlName] = useState('')
    const [dlStatus, setDlStatus] = useState(null)
    const [dlLoading, setDlLoading] = useState(false)

    const handleUpload = async e => {
        e.preventDefault()
        if (!file) return
        setUploadLoading(true); setUploadStatus(null)
        const fd = new FormData()
        fd.append('file', file)
        try {
            const res = await fetch(`${API}/api/upload-file`, { method: 'POST', body: fd })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Upload failed')
            setUploadStatus({ type: 'success', msg: `Uploaded: ${data.filename} (${(data.size / 1024).toFixed(1)} KB)` })
            setFile(null)
            e.target.reset()
        } catch (err) {
            setUploadStatus({ type: 'error', msg: err.message })
        } finally {
            setUploadLoading(false)
        }
    }

    const handleDownload = async e => {
        e.preventDefault()
        if (!dlName.trim()) return
        setDlLoading(true); setDlStatus(null)
        try {
            const res = await fetch(`${API}/api/get-file?filename=${encodeURIComponent(dlName.trim())}`)
            if (!res.ok) {
                const d = await res.json()
                throw new Error(d.error || 'Download failed')
            }
            const blob = await res.blob()
            const url = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = url; a.download = dlName.trim(); a.click()
            URL.revokeObjectURL(url)
            setDlStatus({ type: 'success', msg: `Downloaded: ${dlName.trim()}` })
        } catch (err) {
            setDlStatus({ type: 'error', msg: err.message })
        } finally {
            setDlLoading(false)
        }
    }

    return (
        <div className="panel">
            <div className="panel-title">📁 File Storage</div>

            <form onSubmit={handleUpload}>
                <div className="field">
                    <label htmlFor="file-input">Choose a file</label>
                    <input id="file-input" type="file" onChange={e => setFile(e.target.files[0])} required />
                </div>
                <button type="submit" disabled={uploadLoading || !file}>
                    {uploadLoading && <span className="spinner" />}
                    {uploadLoading ? 'Uploading…' : 'Upload File'}
                </button>
            </form>
            {uploadStatus && <div className={`alert ${uploadStatus.type}`}>{uploadStatus.msg}</div>}

            <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '1rem 0' }} />

            <form onSubmit={handleDownload}>
                <div className="field">
                    <label htmlFor="dl-name">Filename to retrieve</label>
                    <input id="dl-name" type="text" placeholder="example.txt"
                        value={dlName} onChange={e => setDlName(e.target.value)} required />
                </div>
                <button type="submit" className="btn-secondary" disabled={dlLoading}>
                    {dlLoading && <span className="spinner" />}
                    {dlLoading ? 'Downloading…' : 'Download File'}
                </button>
            </form>
            {dlStatus && <div className={`alert ${dlStatus.type}`}>{dlStatus.msg}</div>}
        </div>
    )
}

// ── Metadata Table ──────────────────────────────────────────────
function MetadataTable() {
    const [rows, setRows] = useState([])
    const [loading, setLoading] = useState(true)

    const fetchRows = useCallback(async () => {
        setLoading(true)
        try {
            const res = await fetch(`${API}/api/metadata`)
            const data = await res.json()
            setRows(data)
        } catch { /* ignore */ }
        finally { setLoading(false) }
    }, [])

    useEffect(() => { fetchRows() }, [fetchRows])
    useEffect(() => {
        window.addEventListener('metadata-updated', fetchRows)
        return () => window.removeEventListener('metadata-updated', fetchRows)
    }, [fetchRows])

    return (
        <div className="panel full-panel">
            <div className="panel-title" style={{ justifyContent: 'space-between' }}>
                <span>🗄️ Metadata Records</span>
                <button onClick={fetchRows} className="btn-secondary"
                    style={{ width: 'auto', padding: '3px 12px', marginTop: 0, fontSize: '0.75rem' }}>
                    Refresh
                </button>
            </div>
            {loading ? (
                <p className="empty"><span className="spinner" style={{ borderTopColor: 'var(--accent-light)' }} />Loading…</p>
            ) : rows.length === 0 ? (
                <p className="empty">No metadata records yet. Use the form above to add one.</p>
            ) : (
                <div className="table-wrap">
                    <table>
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>Title</th>
                                <th>Description</th>
                                <th>File Path</th>
                                <th>Created</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r, i) => (
                                <tr key={r._id}>
                                    <td>{i + 1}</td>
                                    <td>{r.title}</td>
                                    <td>{r.description}</td>
                                    <td><code style={{ fontSize: '0.78rem', color: 'var(--accent-light)' }}>{r.filePath}</code></td>
                                    <td style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                        {new Date(r.createdAt).toLocaleString()}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    )
}
