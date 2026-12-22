<?php
/**
 * Tests for the Able Player block.
 *
 * @package AblePlayer
 */

/**
 * Exercise block rendering.
 */
class Tests_AblePlayer_Block extends WP_UnitTestCase {
	/**
	 * Test the registered API version and editor asset URLs.
	 */
	public function test_block_registration() {
		$block = WP_Block_Type_Registry::get_instance()->get_registered( 'ableplayer/player' );
		$this->assertSame( 3, $block->api_version );
		$this->assertSame(
			plugins_url( 'assets/js/block.js', dirname( __DIR__ ) . '/src/ableplayer.php' ),
			wp_scripts()->registered['ableplayer-block']->src
		);
		$this->assertSame(
			plugins_url( 'assets/css/block-editor.css', dirname( __DIR__ ) . '/src/ableplayer.php' ),
			wp_styles()->registered['ableplayer-block-editor']->src
		);
	}

	/**
	 * Test the REST-rendered preview with media-query sources and text tracks.
	 */
	public function test_block_preview_endpoint() {
		$user     = self::factory()->user->create( array( 'role' => 'editor' ) );
		$old_user = get_current_user_id();
		wp_set_current_user( $user );
		$request = new WP_REST_Request( 'POST', '/wp/v2/block-renderer/ableplayer/player' );
		$request->set_param( 'context', 'edit' );
		$request->set_param(
			'attributes',
			array(
				'mediaType' => 'video',
				'sources'   => array(
					array( 'url' => 'https://example.com/main.mp4' ),
					array(
						'url'   => 'https://example.com/portrait.mp4',
						'media' => '(orientation: portrait)',
					),
				),
				'tracks'    => array(
					array(
						'kind'     => 'subtitles',
						'url'      => 'https://example.com/es.vtt',
						'language' => 'es',
					),
				),
			)
		);
		$response = rest_get_server()->dispatch( $request );
		wp_set_current_user( $old_user );

		$this->assertSame( 200, $response->get_status() );
		$html = $response->get_data()['rendered'];
		$this->assertStringContainsString( 'data-able-player', $html );
		$this->assertStringContainsString( 'media="(orientation: portrait)"', $html );
		$this->assertStringContainsString( 'kind="subtitles" src="https://example.com/es.vtt" srclang="es"', $html );
	}

	/**
	 * Test media query ordering, alternate videos, and multiple tracks.
	 */
	public function test_video_sources_and_tracks() {
		$html = ableplayer_render_block(
			array(
				'mediaType' => 'video',
				'poster'    => 'https://example.com/poster.jpg',
				'sources'   => array(
					array(
						'url'         => 'https://example.com/main.mp4',
						'description' => 'https://example.com/main-described.mp4',
						'sign'        => 'https://example.com/main-sign.mp4',
					),
					array(
						'url'         => 'https://example.com/portrait.mp4',
						'media'       => '(orientation: portrait)',
						'description' => 'https://example.com/portrait-described.mp4',
						'sign'        => 'https://example.com/portrait-sign.mp4',
					),
				),
				'tracks'    => array(
					array(
						'kind'     => 'captions',
						'url'      => 'https://example.com/en.vtt',
						'language' => 'en',
						'label'    => 'English',
					),
					array(
						'kind'     => 'subtitles',
						'url'      => 'https://example.com/es.vtt',
						'language' => 'es',
						'label'    => 'Spanish',
					),
					array(
						'kind'     => 'subtitles',
						'url'      => 'https://example.com/fr.vtt',
						'language' => 'fr',
						'label'    => 'French',
					),
					array(
						'kind' => 'chapters',
						'url'  => 'https://example.com/chapters.vtt',
					),
					array(
						'kind' => 'descriptions',
						'url'  => 'https://example.com/descriptions.vtt',
					),
				),
			)
		);
		$this->assertStringContainsString( '<video ', $html );
		$this->assertStringContainsString( 'data-able-player', $html );
		$this->assertStringContainsString( 'poster="https://example.com/poster.jpg"', $html );
		$this->assertLessThan( strpos( $html, 'src="https://example.com/main.mp4"' ), strpos( $html, 'src="https://example.com/portrait.mp4"' ) );
		$this->assertStringContainsString( 'media="(orientation: portrait)"', $html );
		$this->assertStringContainsString( 'data-desc-src="https://example.com/portrait-described.mp4"', $html );
		$this->assertStringContainsString( 'data-sign-src="https://example.com/main-sign.mp4"', $html );
		$this->assertStringContainsString( 'kind="subtitles" src="https://example.com/es.vtt" srclang="es" label="Spanish"', $html );
		$this->assertStringContainsString( 'kind="subtitles" src="https://example.com/fr.vtt" srclang="fr" label="French"', $html );
		$this->assertSame( 5, substr_count( $html, '<track ' ) );
	}

	/**
	 * Test audio rendering, incomplete entries, unsafe values, and unique IDs.
	 */
	public function test_audio_and_incomplete_entries() {
		$attributes = array(
			'mediaType' => 'audio',
			'poster'    => 'https://example.com/poster.jpg',
			'sources'   => array(
				array(
					'url'  => 'https://example.com/audio.mp3',
					'sign' => 'https://example.com/sign.mp4',
				),
				array( 'url' => 'https://example.com/incomplete.mp3' ),
				array(
					'url'   => 'javascript:alert(1)',
					'media' => '(min-width: 1px)',
				),
			),
			'tracks'    => array(
				array(
					'kind' => 'subtitles',
					'url'  => 'https://example.com/missing-language.vtt',
				),
				array(
					'kind' => 'invalid',
					'url'  => 'https://example.com/invalid.vtt',
				),
			),
		);
		$html       = ableplayer_render_block( $attributes );
		$this->assertStringContainsString( '<audio ', $html );
		$this->assertStringNotContainsString( 'poster=', $html );
		$this->assertStringNotContainsString( 'data-sign-src', $html );
		$this->assertStringNotContainsString( 'incomplete.mp3', $html );
		$this->assertStringNotContainsString( 'javascript:', $html );
		$this->assertStringNotContainsString( '<track ', $html );
		$this->assertNotSame( $html, ableplayer_render_block( $attributes ) );
		$this->assertSame( '', ableplayer_render_block( array( 'sources' => array() ) ) );
	}
}
