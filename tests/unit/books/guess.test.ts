import { describe, expect, it } from 'vitest'

import { guessCategory, guessSeries } from '@/apps/books/guess'

describe('series', () => {
  const guess = (title: string, volumeNumber?: string, known: string[] = []) =>
    guessSeries({ title, volumeNumber }, known)

  it.each([
    ['การ์ตูน One Piece เล่ม 100', 'One Piece'],
    ['การ์ตูน ดาบพิฆาตอสูร เล่ม 17', 'ดาบพิฆาตอสูร'],
    ['โรงเรียน ONE PIECE เล่ม 11', 'โรงเรียน ONE PIECE'],
    ['Re:Zero รีเซทชีวิต ฝ่าวิกฤตต่างโลก Vol. 3', 'Re:Zero รีเซทชีวิต ฝ่าวิกฤตต่างโลก'],
    ['ไลท์โนเวล Sword Art Online เล่มที่ 4 (ฉบับพิเศษ)', 'Sword Art Online'],
    ['One Piece, Vol. 3: Don’t Get Fooled Again', 'One Piece'],
    ['ワンピース 第3巻', 'ワンピース'],
    ['ワンピース 3巻', 'ワンピース'],
    ['ดาบพิฆาตอสูร เล่ม ๑๗', 'ดาบพิฆาตอสูร'],
    ['Comic Girls เล่ม 2', 'Comic Girls'],
    ['การ์ตูนที่รัก เล่ม 2', 'การ์ตูนที่รัก'],
  ])('%s', (title, series) => expect(guess(title)).toBe(series))

  it('takes a bare number as the volume only if the record says so', () => {
    expect(guess('ONE PIECE 1', '1')).toBe('ONE PIECE')
    expect(guess('One Piece (12)', '12')).toBe('One Piece')
    expect(guess('ONE PIECE 1')).toBe('')
    expect(guess('Area 51', '2')).toBe('')
  })

  it('uses the spelling of a series the user has', () => {
    expect(guess('การ์ตูน One-Piece เล่ม 100', '100', ['Naruto', 'ONE PIECE'])).toBe('ONE PIECE')
    expect(guess('re zero', undefined, ['Re:Zero'])).toBe('Re:Zero')
    expect(guess('โรงเรียน ONE PIECE เล่ม 11', '11', ['ONE PIECE'])).toBe('โรงเรียน ONE PIECE')
  })

  it.each(['Harry Potter', '1984', 'เล่ม 3', '', 'Revolver 3', '!!! เล่มเดียวจบ'])(
    'does not guess from “%s”',
    (title) => expect(guess(title, undefined, ['One Piece', '???'])).toBe(''),
  )
})

describe('category', () => {
  const MINE = ['Cookbooks', 'Light novel', 'Manga']
  const guess = (title: string, about: string[] = [], categories = MINE) =>
    guessCategory({ title, about }, categories)

  it.each([
    ['การ์ตูน One Piece เล่ม 100', [], 'Manga'],
    ['ONE PIECE 1', ['การ์ตูนมังงะ-Manga'], 'Manga'],
    ['One Piece', ['Comics & Graphic Novels'], 'Manga'],
    ['Re:Zero เล่ม 3', ['นิยายแปลญี่ปุ่น'], 'Light novel'],
    ['Re:Zero (Light Novel) Vol. 3', ['Manga'], 'Light novel'],
    ['Re:Zero เล่ม 3', ['การ์ตูน/ไลท์โนเวล'], ''],
    ['Romance of the Mangaka', ['Comical stories', 'นิยาย'], ''],
  ])('%s %j', (title, about, category) => expect(guess(title, about)).toBe(category))

  it('only offers a category the user has', () => {
    expect(guess('การ์ตูน One Piece เล่ม 1', [], ['การ์ตูนญี่ปุ่น', 'Light novel'])).toBe('การ์ตูนญี่ปุ่น')
    expect(guess('การ์ตูน One Piece เล่ม 1', [], ['Light novel'])).toBe('')
  })
})
