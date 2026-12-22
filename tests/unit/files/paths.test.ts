import { describe, expect, it } from 'vitest'

import {
  apiPath,
  baseName,
  checkName,
  isWithin,
  nameProblem,
  normalizePath,
  parentPath,
  parsePath,
  PathError,
  pathFromSegments,
  uniqueName,
} from '@/apps/files/paths'

describe('names', () => {
  it('accepts ordinary names, spaces, dots and any script', () => {
    for (const name of ['report.pdf', 'My Photos', '.env', 'a..b', 'รูป ๒๕๖๗', '🙂 notes.txt', '...']) {
      expect(nameProblem(name)).toBeNull()
    }
  })

  it('refuses names that could leave their folder or hide characters', () => {
    for (const name of ['', '   ', '.', '..', 'a/b', 'a\\b', '..\\..\\etc', 'nul\u0000byte', 'line\nbreak', 'tab\t', ' ']) {
      expect(nameProblem(name)).not.toBeNull()
      expect(() => checkName(name)).toThrow(PathError)
    }
  })

  it('limits names to 255 bytes, counting UTF-8', () => {
    expect(nameProblem('a'.repeat(255))).toBeNull()
    expect(nameProblem('a'.repeat(256))).not.toBeNull()
    // Thai letters are 3 bytes each.
    expect(nameProblem('ก'.repeat(85))).toBeNull()
    expect(nameProblem('ก'.repeat(86))).not.toBeNull()
  })

  it('stores names in Unicode form C', () => {
    expect(checkName('café')).toBe('café')
  })
})

describe('paths', () => {
  it('normalizes slashes and never resolves "." or ".."', () => {
    expect(normalizePath('')).toBe('')
    expect(normalizePath('/')).toBe('')
    expect(normalizePath('/a//b/')).toBe('a/b')
    expect(parsePath('Photos/2024/beach.jpg')).toEqual(['Photos', '2024', 'beach.jpg'])
    for (const path of ['../etc/passwd', 'a/../../b', 'a/./b', './a', 'a/..', '..', 'a\\..\\b']) {
      expect(() => parsePath(path)).toThrow(PathError)
    }
  })

  it('limits depth and length', () => {
    expect(() => parsePath(Array(33).fill('a').join('/'))).toThrow(PathError)
    expect(parsePath(Array(32).fill('a').join('/'))).toHaveLength(32)
    expect(() => parsePath('a/'.repeat(3000))).toThrow(PathError)
  })

  it('decodes URL segments one by one and refuses encoded separators and dots', () => {
    expect(pathFromSegments([])).toBe('')
    expect(pathFromSegments(['My%20Photos', 'a%2Bb.jpg'])).toBe('My Photos/a+b.jpg')
    expect(pathFromSegments(['caf%C3%A9'])).toBe('café')
    expect(pathFromSegments(['a', '', 'b'])).toBe('a/b')
    for (const segments of [['%2e%2e', 'etc'], ['a%2Fb'], ['a%5Cb'], ['%00'], ['%E0%A4%A'], ['.'], ['%2E']]) {
      expect(() => pathFromSegments(segments)).toThrow(PathError)
    }
  })

  it('splits and compares paths', () => {
    expect(parentPath('a/b/c')).toBe('a/b')
    expect(parentPath('a')).toBe('')
    expect(baseName('a/b/c.txt')).toBe('c.txt')
    expect(isWithin('a/b', 'a')).toBe(true)
    expect(isWithin('a', 'a')).toBe(true)
    expect(isWithin('ab', 'a')).toBe(false)
    expect(isWithin('anything', '')).toBe(true)
  })

  it('encodes API addresses name by name', () => {
    expect(apiPath('raw', 'My Photos/a#1?.jpg')).toBe('/-/files/api/v1/raw/My%20Photos/a%231%3F.jpg')
    expect(apiPath('tree', '')).toBe('/-/files/api/v1/tree')
  })
})

describe('uniqueName', () => {
  it('numbers taken names before the extension, and whole names of folders', () => {
    expect(uniqueName('a.txt', [])).toBe('a.txt')
    expect(uniqueName('a.txt', ['a.txt'])).toBe('a (2).txt')
    expect(uniqueName('a.txt', ['a.txt', 'a (2).txt'])).toBe('a (3).txt')
    expect(uniqueName('.env', ['.env'])).toBe('.env (2)')
    expect(uniqueName('v1.2', ['v1.2'], true)).toBe('v1.2 (2)')
  })
})
