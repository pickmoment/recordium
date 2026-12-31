import { useEffect, useState } from 'react'
import { FilePlus2, FolderOpen, Trash2, Upload } from 'lucide-react'
import type { DialogProps } from './StudioDialog'
import { formatTime, newProject } from '../projects/model'
import { deleteProject, listProjects } from '../projects/storage'

type ProjectsList = Awaited<ReturnType<typeof listProjects>>

export function Projects({ studio: s, close }: DialogProps) {
  const [items, setItems] = useState<ProjectsList>()
  const [pending, confirm] = useState('')
  const [name, rename] = useState(s.p.name)
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    void listProjects()
      .then((list) => {
        if (active) setItems(list)
      })
      .catch(() => setError(true))
    return () => {
      active = false
    }
  }, [s.saved])
  const busy = s.recording || !!s.busy || s.saved === '저장 실패' || s.saved === '저장 중'
  return (
    <>
      <form
        className="rd-row"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) {
            s.set((p) => ({ ...p, name: name.trim() }))
            s.notify('프로젝트 이름을 변경했습니다.')
          }
        }}
      >
        <input
          className="rd-fill"
          aria-label="현재 프로젝트 이름"
          maxLength={100}
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
        <button type="submit" disabled={!name.trim() || name.trim() === s.p.name}>
          이름 변경
        </button>
      </form>
      <div className="rd-row">
        <button
          className="rd-fill rd-primary"
          disabled={busy}
          onClick={() => {
            s.open(newProject())
            close()
          }}
        >
          <FilePlus2 /> 새 프로젝트
        </button>
        <button
          className="rd-fill"
          disabled={busy}
          onClick={() => {
            s.file.current?.click()
            close()
          }}
        >
          <Upload /> 파일 가져오기
        </button>
      </div>
      <p>오디오 또는 .recordium 백업을 열 수 있습니다.</p>
      <strong>이 기기에 저장된 프로젝트</strong>
      {error ? (
        <p role="alert">저장소에 접근할 수 없습니다. 내보내기에서 백업을 저장해 주세요.</p>
      ) : !items ? (
        <p>불러오는 중…</p>
      ) : (
        <div className="rd-list">
          {items.map((item) => {
            const current = s.p.id === item.id
            return (
              <div className="rd-item" key={item.id}>
                <button
                  className="rd-entry"
                  disabled={busy || current}
                  onClick={() => {
                    void s.openId(item.id)
                    close()
                  }}
                >
                  <FolderOpen />
                  <span className="rd-fill">
                    <b>{item.name}</b>
                    <small>
                      {formatTime(item.duration)} ·{' '}
                      {new Date(item.updated).toLocaleString('ko-KR', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </small>
                  </span>
                </button>
                {current ? (
                  <span className="rd-tag">사용 중</span>
                ) : pending === item.id ? (
                  <>
                    <button onClick={() => confirm('')}>취소</button>
                    <button
                      className="rd-danger"
                      disabled={busy}
                      onClick={() =>
                        void s.task('프로젝트 삭제 중', async () => {
                          await deleteProject(item.id)
                          setItems(items.filter((other) => item.id !== other.id))
                          confirm('')
                        })
                      }
                    >
                      영구 삭제
                    </button>
                  </>
                ) : (
                  <button
                    className="rd-icon"
                    aria-label={item.name + ' 삭제'}
                    disabled={busy}
                    onClick={() => confirm(item.id)}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
