import test from 'node:test';
import assert from 'node:assert/strict';
import { createMinecraftLaunchConfig } from './launch-config.js';

const base = {
  id: '1.20.4', type: 'release', mainClass: 'net.minecraft.client.main.Main',
  assetIndex: { id: '12' },
  libraries: [
    { name: 'common', downloads: { artifact: { path: 'org/example/common.jar' } } },
    { name: 'windows-only', rules: [{ action: 'allow', os: { name: 'windows' } }], downloads: { artifact: { path: 'org/example/win.jar' } } }
  ],
  arguments: {
    jvm: ['-Xmx2G', '-cp', '${classpath}', { rules: [{ action: 'allow', os: { name: 'windows' } }], value: '-Dwin=true' }],
    game: ['--username', '${auth_player_name}', { rules: [{ action: 'allow', features: { demo: true } }], value: '--demo' }]
  }
};

const options = {
  platform: { os: 'windows', arch: 'x64' },
  gameDirectory: 'C:/Games/.minecraft', assetsDirectory: 'C:/Games/.minecraft/assets',
  nativesDirectory: 'C:/Games/.minecraft/natives', clientJar: 'C:/Games/.minecraft/client.jar',
  librariesDirectory: 'C:/Games/.minecraft/libraries', javaExecutable: 'C:/Java/bin/java.exe',
  playerName: 'Player', uuid: '00000000-0000-0000-0000-000000000000',
  accessToken: 'token-value'
};

test('builds Windows classpath and expands modern launch arguments', () => {
  const result = createMinecraftLaunchConfig(base, { ...options, features: { demo: true } });
  assert.match(result.classpath, /common.jar;.*win.jar;.*client.jar/);
  assert.deepEqual(result.gameArgs, ['--username', 'Player', '--demo']);
  assert.deepEqual(result.jvmArgs, ['-Xmx2G', '-cp', result.classpath, '-Dwin=true']);
  assert.equal(result.args.at(-4), 'net.minecraft.client.main.Main');
  assert.equal(result.javaExecutable, options.javaExecutable);
});

test('uses platform library rules and POSIX classpath separator', () => {
  const result = createMinecraftLaunchConfig(base, { ...options, platform: { os: 'linux', arch: 'x64' } });
  assert.match(result.classpath, /common.jar:.*client.jar/);
  assert.doesNotMatch(result.classpath, /win.jar/);
  assert.deepEqual(result.gameArgs, ['--username', 'Player']);
});

test('supports legacy minecraftArguments metadata', () => {
  const legacy = { id: '1.8.9', mainClass: 'net.minecraft.client.main.Main', minecraftArguments: '--username "${auth_player_name}" --gameDir "${game_directory}"' };
  const result = createMinecraftLaunchConfig(legacy, options);
  assert.deepEqual(result.gameArgs, ['--username', 'Player', '--gameDir', options.gameDirectory]);
});

test('builds a shell-free Quilt client launch configuration from merged loader metadata', () => {
  const quilt = {
    id: '1.20.1',
    mainClass: 'org.quiltmc.loader.impl.launch.knot.KnotClient',
    libraries: [{ name: 'org.quiltmc:quilt-loader:0.27.1',
      downloads: { artifact: { path: 'org/quiltmc/quilt-loader/0.27.1/quilt-loader-0.27.1.jar' } } }],
    arguments: {
      jvm: ['-Dquilt.loader=true', '-cp', '${classpath}'],
      game: ['--username', '${auth_player_name}', '--quilt']
    }
  };
  const result = createMinecraftLaunchConfig(quilt, options);
  assert.equal(result.mainClass, 'org.quiltmc.loader.impl.launch.knot.KnotClient');
  assert.deepEqual(result.gameArgs, ['--username', 'Player', '--quilt']);
  assert.ok(result.jvmArgs.includes('-Dquilt.loader=true'));
  assert.ok(result.args.includes('org.quiltmc.loader.impl.launch.knot.KnotClient'));
  assert.equal(result.args.includes('&&'), false);
});

test('rejects missing launch inputs and unsafe library paths', () => {
  assert.throws(() => createMinecraftLaunchConfig(base, { ...options, accessToken: '' }), /accessToken/);
  const unsafe = { ...base, libraries: [{ downloads: { artifact: { path: '../escape.jar' } } }] };
  assert.throws(() => createMinecraftLaunchConfig(unsafe, options), /Unsafe Minecraft library path/);
});

test('does not invoke shell and returns a structured argument vector', () => {
  const result = createMinecraftLaunchConfig(base, options);
  assert.ok(Array.isArray(result.args));
  assert.equal(result.args.includes('&&'), false);
  assert.ok(result.args.includes('-cp'));
  assert.equal(result.args.filter(value => value === '-cp').length, 1);
});


test('keeps legacy vanilla arguments when a Fabric profile adds modern arguments', () => {
  const fabricLegacy = {
    id: '1.8.9',
    mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
    minecraftArguments: '--username ${auth_player_name} --gameDir "${game_directory}" --assetsDir "${assets_root}"',
    libraries: [],
    arguments: { game: ['--fabric'], jvm: ['-Dfabric.test=true'] }
  };
  const result = createMinecraftLaunchConfig(fabricLegacy, options);
  assert.deepEqual(result.gameArgs, [
    '--username', 'Player',
    '--gameDir', options.gameDirectory,
    '--assetsDir', options.assetsDirectory,
    '--fabric'
  ]);
  assert.equal(result.args.includes('-Dfabric.test=true'), true);
  assert.equal(result.mainClass, 'net.fabricmc.loader.impl.launch.knot.KnotClient');
});
