// the two element helpers the Grotto screen expects from its host
const make = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const btn = (label, onclick, cls) => make('button', {type: 'button', className: 'sx-btn' + (cls ? ' ' + cls : ''), textContent: label, onclick});
