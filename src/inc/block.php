<?php
/**
 * Able Player block registration and rendering.
 *
 * @package AblePlayer
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Register the block and its editor script.
 */
function ableplayer_register_block() {
	wp_register_script(
		'ableplayer-block',
		plugins_url( 'assets/js/block.js', dirname( __DIR__ ) . '/ableplayer.php' ),
		array( 'wp-api-fetch', 'wp-blocks', 'wp-block-editor', 'wp-components', 'wp-data', 'wp-dom', 'wp-element', 'wp-i18n' ),
		ABLEPLAYER_VERSION,
		true
	);
	wp_set_script_translations( 'ableplayer-block', 'ableplayer' );
	$debug    = SCRIPT_DEBUG || ABLEPLAYER_DEBUG;
	$base     = dirname( __DIR__ ) . '/ableplayer.php';
	$settings = ableplayer_get_settings();
	unset( $settings['last_shortcode'] );
	$player_js  = $debug ? 'ableplayer.js' : 'ableplayer.min.js';
	$player_css = $debug ? 'node_modules/ableplayer/styles/ableplayer.css' : 'node_modules/ableplayer/build/ableplayer.min.css';
	$media_js   = $debug ? 'media.js' : 'media.min.js';
	$cookie_js  = $debug ? 'node_modules/js-cookie/dist/js.cookie.js' : 'node_modules/js-cookie/dist/js.cookie.min.js';
	wp_localize_script(
		'ableplayer-block',
		'ableplayerBlockPreview',
		array(
			'settings' => $settings,
			'language' => get_bloginfo( 'language' ),
			'jquery'   => includes_url( 'js/jquery/jquery.min.js' ),
			'media'    => plugins_url( 'assets/js/' . $media_js, $base ),
			'cookie'   => 'true' === $settings['cookies'] ? plugins_url( $cookie_js, $base ) : '',
			'player'   => apply_filters( 'able_player_js', plugins_url( 'node_modules/ableplayer/build/' . $player_js, $base ), $debug ),
			'style'    => apply_filters( 'able_player_css', plugins_url( $player_css, $base ), $debug ),
		)
	);
	wp_register_style(
		'ableplayer-block-editor',
		plugins_url( 'assets/css/block-editor.css', dirname( __DIR__ ) . '/ableplayer.php' ),
		array(),
		ABLEPLAYER_VERSION
	);
	register_block_type(
		'ableplayer/player',
		array(
			'api_version'     => 3,
			'editor_script'   => 'ableplayer-block',
			'editor_style'    => 'ableplayer-block-editor',
			'render_callback' => 'ableplayer_render_block',
			'attributes'      => array(
				'mediaType' => array(
					'type'    => 'string',
					'default' => 'video',
					'enum'    => array( 'video', 'audio' ),
				),
				'sources'   => array(
					'type'    => 'array',
					'default' => array(),
				),
				'tracks'    => array(
					'type'    => 'array',
					'default' => array(),
				),
				'poster'    => array(
					'type'    => 'string',
					'default' => '',
				),
			),
		)
	);
}
add_action( 'init', 'ableplayer_register_block' );

/**
 * Render a player from block attributes.
 *
 * The first source is the fallback; media-query sources precede it in output
 * because Able Player selects the first matching source.
 *
 * @param array $attributes Block attributes.
 * @return string
 */
function ableplayer_render_block( $attributes ) {
	$sources  = isset( $attributes['sources'] ) && is_array( $attributes['sources'] ) ? $attributes['sources'] : array();
	$main     = isset( $sources[0] ) && is_array( $sources[0] ) ? $sources[0] : array();
	$main_url = isset( $main['url'] ) && is_string( $main['url'] ) ? esc_url( $main['url'] ) : '';
	if ( ! $main_url ) {
		return '';
	}

	$type   = isset( $attributes['mediaType'] ) && 'audio' === $attributes['mediaType'] ? 'audio' : 'video';
	$poster = isset( $attributes['poster'] ) && is_string( $attributes['poster'] ) ? esc_url( $attributes['poster'] ) : '';
	$output = '<div ' . get_block_wrapper_attributes() . '><' . $type . ' id="' . esc_attr( wp_unique_id( 'able-player-block-' ) ) . '" data-able-player preload="metadata"';
	if ( 'video' === $type ) {
		$output .= ' playsinline';
		if ( $poster ) {
			$output .= ' poster="' . $poster . '"';
		}
	}
	$output .= '>';

	$alternatives   = array_slice( $sources, 1 );
	$alternatives[] = $main;
	foreach ( $alternatives as $index => $source ) {
		if ( ! is_array( $source ) ) {
			continue;
		}
		$url   = isset( $source['url'] ) && is_string( $source['url'] ) ? esc_url( $source['url'] ) : '';
		$query = isset( $source['media'] ) && is_string( $source['media'] ) ? trim( $source['media'] ) : '';
		// Incomplete alternatives must not override the fallback.
		if ( ! $url || ( $index < count( $alternatives ) - 1 && ! $query ) ) {
			continue;
		}
		$output .= '<source src="' . $url . '"';
		if ( $query && $index < count( $alternatives ) - 1 ) {
			$output .= ' media="' . esc_attr( $query ) . '"';
		}
		if ( 'video' === $type ) {
			foreach ( array(
				'description' => 'data-desc-src',
				'sign'        => 'data-sign-src',
			) as $key => $attribute ) {
				$value = isset( $source[ $key ] ) && is_string( $source[ $key ] ) ? esc_url( $source[ $key ] ) : '';
				if ( $value ) {
					$output .= ' ' . $attribute . '="' . $value . '"';
				}
			}
		}
		$output .= '>';
	}

	$tracks = isset( $attributes['tracks'] ) && is_array( $attributes['tracks'] ) ? $attributes['tracks'] : array();
	foreach ( $tracks as $track ) {
		if ( ! is_array( $track ) || ! isset( $track['kind'], $track['url'] ) || ! is_string( $track['kind'] ) || ! is_string( $track['url'] ) || ! in_array( $track['kind'], array( 'captions', 'subtitles', 'chapters', 'descriptions' ), true ) ) {
			continue;
		}
		$url = esc_url( $track['url'] );
		if ( ! $url ) {
			continue;
		}
		$lang  = isset( $track['language'] ) && is_string( $track['language'] ) ? trim( $track['language'] ) : '';
		$label = isset( $track['label'] ) && is_string( $track['label'] ) ? trim( $track['label'] ) : '';
		if ( 'subtitles' === $track['kind'] && ! $lang ) {
			continue;
		}
		$output .= '<track kind="' . esc_attr( $track['kind'] ) . '" src="' . $url . '"';
		if ( $lang ) {
			$output .= ' srclang="' . esc_attr( $lang ) . '"';
		}
		if ( $label ) {
			$output .= ' label="' . esc_attr( $label ) . '"';
		}
		$output .= '>';
	}
	return $output . '</' . $type . '></div>';
}
