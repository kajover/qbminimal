// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ApiError, qbitClient } from '@/lib/api'
import { FolderPicker } from './FolderPicker'

it('opens where a file picked before is, but says so when a typed folder doesn\'t exist', async () => {
  // As qBittorrent answers: 404 for a file as for a folder that isn't there.
  vi.spyOn(qbitClient, 'getDirectoryContent').mockImplementation(async (path: string) => {
    if (path !== '/data') throw new ApiError(404, 'Not Found')
    return ['/data/film.mkv']
  })
  render(<FolderPicker open onOpenChange={() => undefined} start="/data/film.mkv" mode="any" onPick={() => undefined} />)
  expect(await screen.findByText('film.mkv')).toBeInTheDocument()
  expect(screen.getByLabelText('Folder path')).toHaveValue('/data')
  fireEvent.change(screen.getByLabelText('Folder path'), { target: { value: '/data/nope' } })
  fireEvent.click(screen.getByRole('button', { name: 'Go' }))
  await waitFor(() => expect(screen.getByText('This folder doesn\'t exist.')).toBeInTheDocument())
})

it('uses the folder typed in, also without Go', async () => {
  vi.spyOn(qbitClient, 'getDirectoryContent').mockResolvedValue([])
  const onPick = vi.fn()
  render(<FolderPicker open onOpenChange={() => undefined} start="/data" mode="dirs" onPick={onPick} />)
  expect(await screen.findByText('Nothing in here')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Folder path'), { target: { value: ' /media/films ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Use this folder' }))
  expect(onPick).toHaveBeenCalledWith('/media/films')
})

it('reads the folder again with Go after it couldn\'t be opened, and lists folder 2 before 10', async () => {
  vi.spyOn(qbitClient, 'getDirectoryContent').mockRejectedValueOnce(new Error('offline')).mockResolvedValue(['/data/Season 10', '/data/Season 2'])
  render(<FolderPicker open onOpenChange={() => undefined} start="/data" mode="dirs" onPick={() => undefined} />)
  expect(await screen.findByText('Couldn\'t open this folder.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Go' }))
  expect((await screen.findAllByText(/^Season/)).map(entry => entry.textContent)).toEqual(['Season 2', 'Season 10'])
})
