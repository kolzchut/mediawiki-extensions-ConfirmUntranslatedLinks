<?php
/**
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License along
 * with this program; if not, write to the Free Software Foundation, Inc.,
 * 51 Franklin Street, Fifth Floor, Boston, MA 02110-1301 USA.
 *
 * @file
 */

namespace MediaWiki\Extension\ConfirmUntranslatedLinks;

use MediaWiki\Output\Hook\AfterFinalPageOutputHook;
use MediaWiki\Output\Hook\BeforePageDisplayHook;
use MediaWiki\ResourceLoader\ResourceLoader;

class Hooks implements AfterFinalPageOutputHook, BeforePageDisplayHook {

	private const MODULE = 'ext.confirmUntranslatedLinks';
	private const LINK_CLASS = 'mw-redirect-extiw';

	/**
	 * @see https://www.mediawiki.org/wiki/Manual:Hooks/BeforePageDisplay
	 * @param \OutputPage $out
	 * @param \Skin $skin
	 */
	public function onBeforePageDisplay( $out, $skin ): void {
		if ( str_contains( $out->getHTML(), self::LINK_CLASS ) ) {
			$out->addModules( self::MODULE );
		}
	}

	/**
	 * Load the module for a link that only the skin prints, such as one in the footer.
	 *
	 * The skin prints its HTML after BeforePageDisplay, and by now the page's list of modules
	 * is in the HTML too, so ask for the module from an inline script.
	 *
	 * @see https://www.mediawiki.org/wiki/Manual:Hooks/AfterFinalPageOutput
	 * @param \MediaWiki\Output\OutputPage $output
	 */
	public function onAfterFinalPageOutput( $output ): void {
		if ( in_array( self::MODULE, $output->getModules(), true ) ) {
			return;
		}

		$html = (string)ob_get_contents();
		$bodyEnd = strrpos( $html, '</body>' );
		if ( $bodyEnd === false || !str_contains( $html, self::LINK_CLASS ) ) {
			return;
		}

		$script = ResourceLoader::makeInlineScript(
			'mw.loader.load("' . self::MODULE . '");'
		);
		ob_clean();
		echo substr_replace( $html, $script . "\n", $bodyEnd, 0 );
	}
}
