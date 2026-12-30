// Verify the five additional offline libraries against the exact npm archives.
// No dependencies or lifecycle scripts are installed. Only the pinned esbuild
// binary runs. Use --offline to require the archives already in the cache.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const sources = {
  matter: ['matter-js', '0.20.0', 'iC9fYR7zVT3HppNnsFsp9XOoQdQN2tUyfaKg4CHLH8bN+j6GT4Gw7IH2rP0tflAebrHFw730RR3DkVSZRX8hwA==', 'build/matter.min.js', 'LICENSE'],
  rot: ['rot-js', '2.2.1', 'lItXH31vj4ebdypayCx9dh98qPr57E7jGW2lVMKxtBHooU3xpGRtLS8kdJIni232tvPJ8Sl0+aqXZj8c6W0MGw==', 'dist/rot.min.js', 'license.txt'],
  svg: ['@svgdotjs/svg.js', '3.2.5', '/VNHWYhNu+BS7ktbYoVGrCmsXDh+chFMaONMwGNdIBcFHrWqk2jY8fNyr3DLdtQUIalvkPfM554ZSFa3dm3nxQ==', 'dist/svg.min.js', 'LICENSE.txt'],
  phaser: ['phaser', '3.90.0', '/cziz/5ZIn02uDkC9RzN8VF9x3Gs3XdFFf9nkiMEQT3p7hQlWuyjy4QWosU802qqno2YSLn2BfqwOKLv/sSVfQ==', 'dist/phaser.min.js', 'LICENSE.md'],
  core: ['@babylonjs/core', '8.32.1', '0wr0BUUUOlyWbRopzISArOxObkFn1B99ap4zPlD+TZsB4HX7ukoZWSe0hXsR0V2c2z3CJV3Q7fVDmd+5Tw5bDg=='],
  esbuild: ['@esbuild/win32-x64', '0.25.12', 'alJC0uCZpTFrSL0CCDjcgleBXPnCrEAhTBILpeAp7M/OFgoqtAetfBzX0xM00MUsVVPpVjlPuMbREqnZCXaTnA==']
}

function verify(name, data) {
  if (!readFileSync(new URL('../web/' + name, import.meta.url)).equals(data)) throw Error(name + ' differs from its source')
  console.log('Verified ' + name)
}

const cache = fileURLToPath(new URL('./.cache/libraries', import.meta.url))
mkdirSync(cache, { recursive: true })
const cwd = mkdtempSync(join(cache, 'compare-'))

try {
  for (const [id, [pkg, version, digest, script, license]] of Object.entries(sources)) {
    const name = pkg.split('/').at(-1)
    const archive = join(cache, id + '.tgz')
    const cached = existsSync(archive)
    if (!cached && process.argv.includes('--offline')) throw Error('Missing archive for ' + pkg)
    const url = 'https://registry.npmjs.org/' + pkg + '/-/' + name + '-' + version + '.tgz'
    const data = cached ? readFileSync(archive) : Buffer.from(await (await fetch(url)).arrayBuffer())
    if (createHash('sha512').update(data).digest('base64') !== digest) throw Error('Unexpected archive for ' + pkg)
    if (!cached) writeFileSync(archive, data, { flag: 'wx' })
    mkdirSync(join(cwd, id))
    const files = script ? ['package/' + script, 'package/' + license] : []
    execFileSync('tar.exe', ['-xzf', '-', '-C', id, ...files], { cwd, input: data })
    if (script) {
      verify(id + '.min.js', readFileSync(join(cwd, id, files[0])))
      verify(id + '-license.txt', readFileSync(join(cwd, id, files[1])))
    }
  }
  writeFileSync(join(cwd, 'babylon.js'), `
export { Engine } from "./core/package/Engines/engine.js"
export { Scene } from "./core/package/scene.js"
export { FreeCamera } from "./core/package/Cameras/freeCamera.js"
export { Vector3 } from "./core/package/Maths/math.vector.js"
export { Color3, Color4 } from "./core/package/Maths/math.color.js"
export { Mesh } from "./core/package/Meshes/mesh.js"
export { VertexData } from "./core/package/Meshes/mesh.vertexData.js"
export { ShaderMaterial } from "./core/package/Materials/shaderMaterial.js"
export { TransformNode } from "./core/package/Meshes/transformNode.js"
`)
  execFileSync(join(cwd, 'esbuild/package/esbuild.exe'), [
    'babylon.js', '--bundle', '--global-name=BABYLON', '--format=iife', '--minify',
    '--target=es2020', '--outfile=babylon.min.js', '--legal-comments=inline'
  ], { cwd })
  verify('babylon.min.js', readFileSync(join(cwd, 'babylon.min.js')))
  const pkg = join(cwd, 'core/package')
  const notice = readFileSync(join(pkg, 'NOTICE.md'), 'utf8').split('The following')[0]
  const summary = 'This is a reduced engine build of @babylonjs/core 8.32.1 for Sunset Ridge, bundled with esbuild.'
  const license = readFileSync(join(pkg, 'license.md'), 'utf8').trimEnd()
  verify('babylon-license.txt', Buffer.from(notice + summary + '\r\n' + license + '\r\n'))
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
