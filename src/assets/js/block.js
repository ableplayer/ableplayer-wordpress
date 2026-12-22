( function ( blocks, blockEditor, components, element, i18n ) {
	const el = element.createElement;
	const __ = i18n.__;
	const sprintf = i18n.sprintf;
	const { Button, Notice, SelectControl, TextControl } = components;
	const { MediaUpload, MediaUploadCheck, useBlockProps } = blockEditor;
	const { useEffect, useRef, useState } = element;

	function previewDocument( markup ) {
		const config = window.ableplayerBlockPreview;
		const doc = document.implementation.createHTMLDocument( '' );
		doc.documentElement.lang = config.language;
		const viewport = doc.createElement( 'meta' );
		viewport.name = 'viewport';
		viewport.content = 'width=device-width, initial-scale=1';
		doc.head.appendChild( viewport );
		const stylesheet = doc.createElement( 'link' );
		stylesheet.rel = 'stylesheet';
		stylesheet.href = config.style;
		doc.head.appendChild( stylesheet );
		const style = doc.createElement( 'style' );
		style.textContent = 'body { margin: 0; }';
		doc.head.appendChild( style );
		const settings = doc.createElement( 'script' );
		settings.textContent = 'var ableplayer = ' + JSON.stringify( { settings: config.settings } ).replace( /</g, '\\u003c' ) + ';';
		doc.head.appendChild( settings );
		doc.body.innerHTML = markup;
		[ config.jquery, config.cookie, config.media, config.player ].filter( Boolean ).forEach( function ( url ) {
			const script = doc.createElement( 'script' );
			script.src = url;
			script.defer = true;
			doc.body.appendChild( script );
		} );
		return '<!DOCTYPE html>' + doc.documentElement.outerHTML;
	}

	function PlayerPreview( props ) {
		const [ markup, setMarkup ] = useState( '' );
		const [ error, setError ] = useState( '' );
		const observer = useRef();
		const attributes = JSON.stringify( props.attributes );
		const postId = window.wp.data.useSelect( function ( select ) {
			const editor = select( 'core/editor' );
			return editor && editor.getCurrentPostId ? editor.getCurrentPostId() : 0;
		}, [] );

		useEffect( function () {
			let current = true;
			const timer = setTimeout( function () {
				const data = { attributes: JSON.parse( attributes ) };
				if ( postId ) {
					data.post_id = postId;
				}
				window.wp.apiFetch( {
					path: '/wp/v2/block-renderer/ableplayer/player?context=edit',
					method: 'POST',
					data,
				} ).then( function ( response ) {
					if ( current ) {
						setMarkup( response.rendered );
						setError( response.rendered ? '' : __( 'Unable to render the preview. Check the media file URL.', 'ableplayer' ) );
					}
				} ).catch( function ( requestError ) {
					if ( current ) {
						setMarkup( '' );
						setError( requestError.message || __( 'Unable to load the player preview.', 'ableplayer' ) );
					}
				} );
			}, 500 );
			return function () {
				current = false;
				clearTimeout( timer );
			};
		}, [ attributes, postId ] );

		useEffect( function () {
			return function () {
				if ( observer.current ) {
					observer.current.disconnect();
				}
			};
		}, [] );

		function resizePreview( event ) {
			const frame = event.currentTarget;
			const doc = frame.contentDocument;
			if ( observer.current ) {
				observer.current.disconnect();
			}
			if ( ! frame.contentWindow.AblePlayer ) {
				setError( __( 'Unable to load Able Player in the preview.', 'ableplayer' ) );
				return;
			}
			const resize = function () {
				frame.style.height = Math.max( 48, Math.ceil( doc.body.getBoundingClientRect().height ) ) + 'px';
			};
			observer.current = new ResizeObserver( resize );
			observer.current.observe( doc.body );
			resize();
		}

		return el(
			'div',
			{ className: 'ableplayer-block-preview' },
			error && el( Notice, { status: 'error', isDismissible: false }, error ),
			markup && el( 'iframe', {
				ref: props.frameRef,
				title: __( 'Able Player preview', 'ableplayer' ),
				srcDoc: previewDocument( markup ),
				onLoad: resizePreview,
				tabIndex: props.isSelected ? 0 : -1,
				allow: 'fullscreen',
			} ),
			! props.isSelected && el( 'div', { className: 'ableplayer-preview-overlay', 'aria-hidden': true } ),
			! markup && ! error && el( 'p', { role: 'status' }, __( 'Loading player preview…', 'ableplayer' ) )
		);
	}

	function FileField( props ) {
		return el(
			'div',
			{ className: 'ableplayer-block-file' },
			el( TextControl, {
				label: props.label,
				type: 'url',
				value: props.value || '',
				onChange: props.onChange,
				help: props.help,
			} ),
			el(
				MediaUploadCheck,
				null,
				el( MediaUpload, {
					allowedTypes: props.allowedTypes,
					onSelect: function ( media ) {
						if ( media && media.url ) {
							props.onChange( media.url );
						}
					},
					render: function ( upload ) {
						return el(
							Button,
							{ variant: 'secondary', onClick: upload.open },
							sprintf( __( 'Choose %s from media library', 'ableplayer' ), props.label )
						);
					},
				} )
			)
		);
	}

	function Edit( props ) {
		const { attributes, setAttributes } = props;
		const sources = attributes.sources.length ? attributes.sources : [ {} ];
		const tracks = attributes.tracks;
		const isVideo = attributes.mediaType === 'video';
		const [ controlsOpen, setControlsOpen ] = useState( props.isSelected );
		const previewRef = useRef();

		function handlePreviewTab( event ) {
			if ( event.defaultPrevented || event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey || ! props.isSelected || ! previewRef.current ) {
				return;
			}
			const frame = previewRef.current;
			const tabbable = window.wp.dom.focus.tabbable;
			const next = tabbable[ event.shiftKey ? 'findPrevious' : 'findNext' ]( event.target );
			if ( next !== frame ) {
				return;
			}
			// Gutenberg's canvas navigation otherwise skips iframes.
			event.preventDefault();
			const body = frame.contentDocument && frame.contentDocument.body;
			const controls = body ? tabbable.find( body ) : [];
			const target = event.shiftKey ? controls[ controls.length - 1 ] : controls[ 0 ];
			( target || frame ).focus();
		}

		const blockProps = useBlockProps( { onKeyDownCapture: handlePreviewTab } );

		useEffect( function () {
			setControlsOpen( props.isSelected );
		}, [ props.isSelected ] );

		function updateItem( key, items, index, field, value ) {
			setAttributes( {
				[ key ]: items.map( function ( item, itemIndex ) {
					return itemIndex === index ? { ...item, [ field ]: value } : item;
				} ),
			} );
		}

		function removeItem( key, items, index ) {
			setAttributes( {
				[ key ]: items.filter( function ( item, itemIndex ) {
					return itemIndex !== index;
				} ),
			} );
		}

		function fileField( label, value, allowedTypes, onChange, help ) {
			return el( FileField, { label, value, allowedTypes, onChange, help } );
		}

		const sourceFields = sources.map( function ( source, index ) {
			const alternative = index > 0;
			const update = function ( field, value ) {
				updateItem( 'sources', sources, index, field, value );
			};
			return el(
				'fieldset',
				{ key: index, className: 'ableplayer-block-section' },
				el(
					'legend',
					null,
					alternative
						? sprintf( __( 'Alternative source (%d)', 'ableplayer' ), index )
						: __( 'Sources', 'ableplayer' )
				),
				fileField(
					__( 'Media file URL', 'ableplayer' ),
					source.url,
					[ attributes.mediaType ],
					function ( value ) { update( 'url', value ); }
				),
				alternative && el( TextControl, {
					label: __( 'Media query', 'ableplayer' ),
					value: source.media || '',
					onChange: function ( value ) { update( 'media', value ); },
					help: __( 'Required for alternatives, for example (orientation: portrait). The first matching alternative is used.', 'ableplayer' ),
				} ),
				alternative && source.url && ! ( source.media || '' ).trim() && el(
					Notice,
					{ status: 'warning', isDismissible: false },
					__( 'Add a media query to include this alternative source in the player.', 'ableplayer' )
				),
				alternative && source.media && ! source.url && el(
					Notice,
					{ status: 'warning', isDismissible: false },
					__( 'Choose or enter a media file to include this alternative source in the player.', 'ableplayer' )
				),
				isVideo && fileField(
					__( 'Described video URL', 'ableplayer' ),
					source.description,
					[ 'video' ],
					function ( value ) { update( 'description', value ); },
					__( 'Use a synchronized video in the same format as this source.', 'ableplayer' )
				),
				isVideo && fileField(
					__( 'Sign language video URL', 'ableplayer' ),
					source.sign,
					[ 'video' ],
					function ( value ) { update( 'sign', value ); },
					__( 'Use a synchronized video in the same format as this source.', 'ableplayer' )
				),
				alternative && el(
					Button,
					{ variant: 'secondary', isDestructive: true, onClick: function () { removeItem( 'sources', sources, index ); } },
					sprintf( __( 'Remove alternative source %d', 'ableplayer' ), index )
				)
			);
		} );

		const trackFields = tracks.map( function ( track, index ) {
			const update = function ( field, value ) {
				updateItem( 'tracks', tracks, index, field, value );
			};
			return el(
				'fieldset',
				{ key: index, className: 'ableplayer-block-section' },
				el( 'legend', null, sprintf( __( 'Text track %d', 'ableplayer' ), index + 1 ) ),
				el( SelectControl, {
					label: __( 'Track type', 'ableplayer' ),
					value: track.kind,
					options: [
						{ label: __( 'Captions', 'ableplayer' ), value: 'captions' },
						{ label: __( 'Subtitles', 'ableplayer' ), value: 'subtitles' },
						{ label: __( 'Chapters', 'ableplayer' ), value: 'chapters' },
						{ label: __( 'Audio description', 'ableplayer' ), value: 'descriptions' },
					],
					onChange: function ( value ) { update( 'kind', value ); },
				} ),
				fileField(
					__( 'WebVTT file URL', 'ableplayer' ),
					track.url,
					[ 'text/vtt' ],
					function ( value ) { update( 'url', value ); },
					__( 'Tracks must use WebVTT (.vtt) format.', 'ableplayer' )
				),
				el( TextControl, {
					label: __( 'Language code', 'ableplayer' ),
					value: track.language || '',
					onChange: function ( value ) { update( 'language', value ); },
					help: __( 'Use a language tag such as en or es. Required for subtitles.', 'ableplayer' ),
				} ),
				el( TextControl, {
					label: __( 'Track label', 'ableplayer' ),
					value: track.label || '',
					onChange: function ( value ) { update( 'label', value ); },
					help: __( 'Shown in the player, for example Español.', 'ableplayer' ),
				} ),
				track.kind === 'subtitles' && track.url && ! ( track.language || '' ).trim() && el(
					Notice,
					{ status: 'warning', isDismissible: false },
					__( 'Add a language code to include this subtitle track in the player.', 'ableplayer' )
				),
				el(
					Button,
					{ variant: 'secondary', isDestructive: true, onClick: function () { removeItem( 'tracks', tracks, index ); } },
					sprintf( __( 'Remove text track %d', 'ableplayer' ), index + 1 )
				)
			);
		} );

		return el(
			'div',
			blockProps,
			sources[ 0 ].url && el( PlayerPreview, { attributes, isSelected: props.isSelected, frameRef: previewRef } ),
			! sources[ 0 ].url && ! props.isSelected && el(
				'p',
				null,
				__( 'Able Player: Select this block to choose a media file.', 'ableplayer' )
			),
			props.isSelected && el(
				Button,
				{
					variant: 'secondary',
					'aria-expanded': controlsOpen,
					'aria-controls': 'ableplayer-block-controls-' + props.clientId,
					onClick: function () { setControlsOpen( ! controlsOpen ); },
				},
				controlsOpen ? __( 'Hide player settings', 'ableplayer' ) : __( 'Show player settings', 'ableplayer' )
			),
			props.isSelected && el(
				'div',
				{
					id: 'ableplayer-block-controls-' + props.clientId,
					className: 'ableplayer-block-controls',
					hidden: ! controlsOpen,
				},
				el( SelectControl, {
					label: __( 'Media type', 'ableplayer' ),
					value: attributes.mediaType,
					options: [
						{ label: __( 'Video', 'ableplayer' ), value: 'video' },
						{ label: __( 'Audio', 'ableplayer' ), value: 'audio' },
					],
					onChange: function ( value ) { setAttributes( { mediaType: value } ); },
				} ),
				! sources[ 0 ].url && el(
					Notice,
					{ status: 'info', isDismissible: false },
					__( 'Choose or enter a main media file to display the player.', 'ableplayer' )
				),
				sourceFields,
				el(
					Button,
					{ variant: 'secondary', onClick: function () { setAttributes( { sources: [ ...sources, {} ] } ); } },
					__( 'Add media query source', 'ableplayer' )
				),
				isVideo && fileField(
					__( 'Poster image URL', 'ableplayer' ),
					attributes.poster,
					[ 'image' ],
					function ( value ) { setAttributes( { poster: value } ); }
				),
				el(
					'fieldset',
					null,
					el( 'legend', null, __( 'Text tracks', 'ableplayer' ) ),
					trackFields,
					el(
						Button,
						{ variant: 'secondary', onClick: function () { setAttributes( { tracks: [ ...tracks, { kind: 'captions' } ] } ); } },
						__( 'Add text track', 'ableplayer' )
					)
				)
			)
		);
	}

	blocks.registerBlockType( 'ableplayer/player', {
		apiVersion: 3,
		title: __( 'Able Player', 'ableplayer' ),
		description: __( 'Add accessible audio or video with Able Player.', 'ableplayer' ),
		icon: 'format-video',
		category: 'media',
		attributes: {
			mediaType: { type: 'string', default: 'video', enum: [ 'video', 'audio' ] },
			sources: { type: 'array', default: [] },
			tracks: { type: 'array', default: [] },
			poster: { type: 'string', default: '' },
		},
		edit: Edit,
		save: function () { return null; },
	} );
} )( window.wp.blocks, window.wp.blockEditor, window.wp.components, window.wp.element, window.wp.i18n );
