const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, 'TweakScriptPreview.jsx'), 'utf8');
const compiled = ts.transpileModule(source.replace(/^import .*;\r?\n/gm, '').replace('export default function', 'function') + '\nmodule.exports = TweakScriptPreview;', {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS }
}).outputText;

function fixture(api) {
  const slots = [];
  let cursor = 0;
  let effects = [];
  const sandbox = { require, module: { exports: {} }, exports: {},
    Button: 'button', ChevronDown: 'down', ChevronUp: 'up',
    window: { desktopApi: { getTweakScriptSource: api } },
    useTranslation: () => ({ t: key => key }), useId: () => 'script-preview',
    useState: initial => {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useEffect: (effect, deps) => {
      const index = cursor++;
      const previous = slots[index];
      if (!previous || deps.some((value, i) => value !== previous.deps[i])) {
        previous?.cleanup?.();
        const slot = slots[index] = { deps };
        effects.push(() => { slot.cleanup = effect(); });
      }
    }
  };
  vm.runInNewContext(compiled, sandbox);
  function render(id = 'fixture') {
    cursor = 0; effects = [];
    const tree = sandbox.module.exports({ tweakId: id });
    effects.forEach(effect => effect());
    return tree;
  }
  return { render };
}
function elements(node, found = []) {
  if (!node?.props) return found;
  found.push(node);
  const children = node.props.children;
  (Array.isArray(children) ? children.flat(Infinity) : [children]).forEach(child => elements(child, found));
  return found;
}
const settle = () => new Promise(setImmediate);

test('script preview shows the first five real lines and expands and collapses the full content', async () => {
  const content = 'one\r\ntwo\r\nthree\r\nfour\r\nfive\r\n<script>six</script>';
  const view = fixture(async () => ({ ok: true, fileName: 'fixture.ps1', content }));
  view.render(); await settle();
  let tree = view.render();
  assert.equal(elements(tree).find(item => item.type === 'code').props.children, 'one\ntwo\nthree\nfour\nfive');
  let toggle = elements(tree).find(item => item.props['aria-expanded'] !== undefined);
  assert.equal(toggle.props['aria-expanded'], false);
  toggle.props.onClick(); tree = view.render();
  assert.match(elements(tree).find(item => item.type === 'code').props.children, /<script>six<\/script>/);
  toggle = elements(tree).find(item => item.props['aria-expanded'] !== undefined);
  assert.equal(toggle.props['aria-expanded'], true);
  assert.equal(toggle.props['aria-controls'], elements(tree).find(item => item.type === 'pre').props.id);
  toggle.props.onClick(); tree = view.render();
  assert.equal(elements(tree).find(item => item.type === 'code').props.children.split('\n').length, 5);
});

test('late responses cannot display the source of the previously selected tweak', async () => {
  let resolveFirst;
  const first = new Promise(resolve => { resolveFirst = resolve; });
  const view = fixture(({ id }) => id === 'first' ? first : Promise.resolve({ ok: true, fileName: 'second.ps1', content: 'second' }));
  view.render('first'); await settle();
  view.render('second'); await settle();
  resolveFirst({ ok: true, content: 'first' }); await settle();
  const tree = view.render('second');
  assert.equal(elements(tree).find(item => item.type === 'code').props.children, 'second');
});

test('a failed source request offers retry and does not display placeholder code', async () => {
  let calls = 0;
  const view = fixture(async () => ++calls === 1 ? { ok: false } : { ok: true, content: 'actual source' });
  view.render(); await settle();
  let tree = view.render();
  assert.equal(elements(tree).some(item => item.type === 'code'), false);
  elements(tree).find(item => item.type === 'button').props.onClick();
  view.render(); await settle(); tree = view.render();
  assert.equal(elements(tree).find(item => item.type === 'code').props.children, 'actual source');
});
