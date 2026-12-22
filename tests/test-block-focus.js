const assert = require( 'assert' );
const fs = require( 'fs' );
const path = require( 'path' );
const vm = require( 'vm' );

let block;
let next;
let controls;
let focused;
const body = {};
const frame = {
	contentDocument: { body },
	focus: function () { focused = 'frame'; },
};
const first = { focus: function () { focused = 'first'; } };
const last = { focus: function () { focused = 'last'; } };
const wp = {
	blocks: { registerBlockType: function ( name, settings ) { block = settings; } },
	blockEditor: {
		useBlockProps: function ( props ) { return props; },
	},
	components: {},
	element: {
		createElement: function ( type, props ) { return { type, props }; },
		useState: function ( value ) { return [ value, function () {} ]; },
		useRef: function () { return { current: frame }; },
		useEffect: function () {},
	},
	i18n: { __: function ( text ) { return text; }, sprintf: function ( text ) { return text; } },
	dom: {
		focus: {
			tabbable: {
				findNext: function () { return next; },
				findPrevious: function () { return next; },
				find: function ( node ) {
					assert.strictEqual( node, body );
					return controls;
				},
			},
		},
	},
};
const script = fs.readFileSync( path.join( __dirname, '..', 'src', 'assets', 'js', 'block.js' ), 'utf8' );
vm.runInNewContext( script, { window: { wp } } );

function handler( selected ) {
	return block.edit( {
		attributes: { mediaType: 'video', sources: [ { url: 'https://example.com/video.mp4' } ], tracks: [], poster: '' },
		isSelected: selected,
		clientId: 'test',
		setAttributes: function () {},
	} ).props.onKeyDownCapture;
}

function event( properties ) {
	return Object.assign( {
		key: 'Tab',
		target: {},
		defaultPrevented: false,
		preventDefault: function () { this.defaultPrevented = true; },
	}, properties );
}

next = frame;
controls = [ first, last ];
let key = event();
handler( true )( key );
assert.strictEqual( focused, 'first' );
assert.strictEqual( key.defaultPrevented, true );

focused = null;
key = event( { shiftKey: true } );
handler( true )( key );
assert.strictEqual( focused, 'last' );
assert.strictEqual( key.defaultPrevented, true );

focused = null;
controls = [];
key = event();
handler( true )( key );
assert.strictEqual( focused, 'frame' );
assert.strictEqual( key.defaultPrevented, true );

focused = null;
frame.contentDocument = null;
key = event();
handler( true )( key );
assert.strictEqual( focused, 'frame' );
assert.strictEqual( key.defaultPrevented, true );
frame.contentDocument = { body };

focused = null;
next = {};
key = event();
handler( true )( key );
assert.strictEqual( focused, null );
assert.strictEqual( key.defaultPrevented, false );

next = frame;
for ( const properties of [ { key: 'Enter' }, { ctrlKey: true }, { defaultPrevented: true } ] ) {
	focused = null;
	key = event( properties );
	handler( true )( key );
	assert.strictEqual( focused, null );
}
focused = null;
key = event();
handler( false )( key );
assert.strictEqual( focused, null );
assert.strictEqual( key.defaultPrevented, false );

console.log( 'Block preview keyboard focus tests passed.' );
