( function () {

	mw.ConfirmUntranslatedLinks = {
		dialog: null,
		windowManager: null,
		loading: false,
		// The link to open once the dialog has loaded, or failed to
		waitingLink: null,
		// Milliseconds to wait for the dialog before opening the link without it
		loadTimeout: 10000,

		initialize: function () {
			return mw.loader.using( [ 'oojs-ui-windows', 'mediawiki.cookie' ] ).then( function () {

				OO.ui.ConfirmDialogDoNotShowAgain = function OoUiConfirmDialog( config ) {
					OO.ui.ConfirmDialogDoNotShowAgain.parent.call( this, config );
				};

				OO.inheritClass( OO.ui.ConfirmDialogDoNotShowAgain, OO.ui.MessageDialog );
				OO.ui.ConfirmDialogDoNotShowAgain.static.name = 'ConfirmDoNotShowAgain';
				OO.ui.ConfirmDialogDoNotShowAgain.static.cookieName = 'confirmDoNotShowAgain';

				OO.ui.ConfirmDialogDoNotShowAgain.prototype.initialize = function ( config ) {
					config = config || {};

					OO.ui.ConfirmDialogDoNotShowAgain.parent.prototype.initialize.call( this, config );

					this.doNotShowAgainCheckbox = new OO.ui.CheckboxInputWidget();
					const responsiveField = new OO.ui.FieldLayout( this.doNotShowAgainCheckbox, {
						align: 'inline',
						label: OO.ui.msg( 'confirmuntranslatedlinks-confirm-checkbox' )
					} );

					this.text.$element.append( responsiveField.$element );
				};

				OO.ui.ConfirmDialogDoNotShowAgain.prototype.shouldShow = function () {
					const dialogName = this.constructor.static.name,
						cookieName = this.constructor.static.cookieName,
						doNotShowAgainValues = JSON.parse( mw.cookie.get( cookieName ) );

					this.constructor.doNotShowAgainValues = doNotShowAgainValues || {};
					if ( doNotShowAgainValues && doNotShowAgainValues[ dialogName ] ) {
						return false;
					}

					return true;
				};

				OO.ui.ConfirmDialogDoNotShowAgain.prototype.saveCookie = function () {
					const dialogName = this.constructor.static.name,
						cookieName = this.constructor.static.cookieName;
					// Check if "do not show again" is checked, and save cookie
					// As a compromise between having a "bring this back" link somewhere and not ever seeing it,
					// Lets limit this cookie to X months?
					// Please note: this cookie is probably shared between several "do not show again" dialogs
					if ( this.doNotShowAgainCheckbox.isSelected() ) {
						this.constructor.doNotShowAgainValues[ dialogName ] = 1;
						mw.cookie.set( cookieName, JSON.stringify( this.constructor.doNotShowAgainValues ) );
					}
				};

				OO.ui.ConfirmDialogDoNotShowAgain.prototype.getActionProcess = function ( action ) {
					if ( action === 'accept' ) {
						this.saveCookie();
					}

					return OO.ui.ConfirmDialogDoNotShowAgain.parent.prototype.getActionProcess.call( this, action );
				};

				/**
				 * @inheritdoc
				 */
				OO.ui.ConfirmDialogDoNotShowAgain.prototype.getSetupProcess = function ( data ) {
					data = data || {};

					// Parent method
					return OO.ui.ConfirmDialogDoNotShowAgain.super.prototype.getSetupProcess.call( this, data );
				};

				OO.ui.ConfirmUntranslatedDialog = function ( config ) {
					OO.ui.ConfirmUntranslatedDialog.parent.call( this, config );
				};

				OO.inheritClass( OO.ui.ConfirmUntranslatedDialog, OO.ui.ConfirmDialogDoNotShowAgain );
				OO.ui.ConfirmUntranslatedDialog.static.name = 'ConfirmUntranslatedLink';
				OO.ui.ConfirmUntranslatedDialog.static.size = OO.ui.isMobile() ? 'small' : 'medium';
				OO.ui.ConfirmUntranslatedDialog.static.title = OO.ui.msg( 'confirmuntranslatedlinks-confirm-title' );
				OO.ui.ConfirmUntranslatedDialog.static.message = OO.ui.msg( 'confirmuntranslatedlinks-confirm-text' );

				OO.ui.ConfirmUntranslatedDialog.prototype.getActionProcess = function ( action ) {
					if ( action === 'accept' ) {
						this.saveCookie();
						// Redirect to the URL this started with
						mw.ConfirmUntranslatedLinks.navigate(
							this.constructor.static.targetUrl,
							this.constructor.static.targetWindow
						);
					} else {
						// Do nothing, the default link behavior was already prevented
					}

					return OO.ui.ConfirmUntranslatedDialog.parent.prototype.getActionProcess.call( this, action );
				};

				/**
				 * @inheritdoc
				 */
				OO.ui.ConfirmUntranslatedDialog.prototype.getSetupProcess = function ( data ) {
					// Parent method
					return OO.ui.ConfirmUntranslatedDialog.parent.prototype.getSetupProcess.call( this, data )
						.next( function () {
							OO.ui.ConfirmUntranslatedDialog.static.targetUrl = data.targetUrl;
							OO.ui.ConfirmUntranslatedDialog.static.targetWindow = data.targetWindow;
						}, this );
				};

				mw.confirmUntranslatedLink = function ( targetUrl ) {
					const windowManager = OO.ui.getWindowManager(),
						confirmDialog = new OO.ui.ConfirmUntranslatedDialog();

					windowManager.addWindows( [ confirmDialog ] );
					return windowManager.openWindow( confirmDialog, {
						targetUrl: targetUrl
					} );
				};
			} );
		},

		registerWindow: function () {
			this.dialog = new OO.ui.ConfirmUntranslatedDialog();
			this.windowManager = OO.ui.getWindowManager();
			this.windowManager.addWindows( [ this.dialog ] );
		},

		/**
		 * Load the dialog, for a limited time: a stalled request, or an answer that is not
		 * the module, never fails, and the click it holds back would lead nowhere.
		 *
		 * @return {Promise}
		 */
		loadDialog: function () {
			return new Promise( function ( resolve, reject ) {
				setTimeout( function () {
					reject( new Error( 'Timed out' ) );
				}, mw.ConfirmUntranslatedLinks.loadTimeout );
				mw.ConfirmUntranslatedLinks.initialize().then( function () {
					mw.ConfirmUntranslatedLinks.registerWindow();
				} ).then( resolve, reject );
			} );
		},

		/**
		 * Load the dialog for the link that was clicked last, and stay out of the way if the
		 * reader has gone elsewhere by the time it has loaded or failed.
		 */
		openWhenLoaded: function () {
			// A mailto: link or a download also counts as leaving. The reader is still here
			// then, and has to click the untranslated link again.
			const forgetLink = function () {
				mw.ConfirmUntranslatedLinks.waitingLink = null;
			};

			// Only during the wait: a beforeunload listener can keep the page out of the
			// browser's cache for the Back button. iOS has no beforeunload, only pagehide.
			window.addEventListener( 'beforeunload', forgetLink );
			window.addEventListener( 'pagehide', forgetLink );

			const takeLink = function () {
				const link = mw.ConfirmUntranslatedLinks.waitingLink;
				window.removeEventListener( 'beforeunload', forgetLink );
				window.removeEventListener( 'pagehide', forgetLink );
				forgetLink();
				return link;
			};
			this.loadDialog().then( function () {
				const link = takeLink();
				if ( link ) {
					mw.ConfirmUntranslatedLinks.openLink( link );
				}
			}, function ( error ) {
				mw.ConfirmUntranslatedLinks.openWithoutDialog( takeLink(), error );
			} );
		},

		/**
		 * @param {HTMLAnchorElement} link
		 */
		openLink: function ( link ) {
			try {
				this.openWindow( link.href, link.target );
			} catch ( error ) {
				this.openWithoutDialog( link, error );
			}
		},

		/**
		 * Give up on the dialog, and leave later clicks to the browser: MediaWiki does not
		 * request a failed module again.
		 *
		 * @param {HTMLAnchorElement|null} link Null when the reader has gone elsewhere
		 * @param {Error} error
		 */
		openWithoutDialog: function ( link, error ) {
			mw.log.warn( 'ConfirmUntranslatedLinks: the dialog is not available.', error );
			this.removeClickListener();
			if ( link ) {
				this.navigate( link.href, link.target );
			}
		},

		openWindow: function ( targetUrl, targetWindow ) {
			if ( mw.ConfirmUntranslatedLinks.dialog.shouldShow() ) {
				this.windowManager.openWindow( this.dialog, {
					targetUrl: targetUrl,
					targetWindow: targetWindow
				} );
			} else {
				this.removeClickListener();
				this.navigate( targetUrl, targetWindow );
			}
		},

		/**
		 * Go where the link would have gone, had its click not been held back.
		 *
		 * @param {string} targetUrl
		 * @param {string} [targetWindow] The link's `target` attribute
		 */
		navigate: function ( targetUrl, targetWindow ) {
			// Not 'noopener': with it, window.open() does not tell whether it was blocked
			const opened = targetWindow && window.open( targetUrl, targetWindow );
			if ( !opened ) {
				// No target, or the popup blocker refused, as it may long after the click
				window.location.href = targetUrl;
			} else if ( targetWindow === '_blank' ) {
				// Browsers give a target="_blank" link no opener, but window.open() does
				opened.opener = null;
			}
		},

		removeClickListener: function () {
			document.removeEventListener( 'click', mw.ConfirmUntranslatedLinks.onClick );
		},

		/**
		 * Find the link that a click would follow in the ordinary way.
		 *
		 * @param {MouseEvent} event
		 * @return {HTMLAnchorElement|null} Null when the click should be left to the browser
		 */
		getClickedLink: function ( event ) {
			// Another handler already cancelled the click, or the reader asked for a new tab,
			// a new window or a download. Enter on a focused link is a click with button 0.
			if (
				event.defaultPrevented || event.button !== 0 ||
				event.ctrlKey || event.shiftKey || event.altKey || event.metaKey
			) {
				return null;
			}

			// The target may be anything inside the link, even a text node, which has no closest()
			const target = event.target,
				element = target instanceof Element ? target : target.parentElement,
				link = element && element.closest( 'a[href]' );

			// A download link saves a file instead of going to a page
			return link && !link.hasAttribute( 'download' ) ? link : null;
		},

		onClick: function ( event ) {
			const link = mw.ConfirmUntranslatedLinks.getClickedLink( event );
			if ( !link ) {
				return;
			}
			if ( !link.classList.contains( 'mw-redirect-extiw' ) ) {
				// The reader chose another link. On iOS nothing else tells so before pagehide.
				mw.ConfirmUntranslatedLinks.waitingLink = null;
				return;
			}

			event.preventDefault();
			if ( mw.ConfirmUntranslatedLinks.dialog ) {
				mw.ConfirmUntranslatedLinks.openLink( link );
				return;
			}

			mw.ConfirmUntranslatedLinks.waitingLink = link;
			// The second click of a double-click must not register a second dialog: the first
			// would then stay on screen, and Cancel would not close it
			if ( !mw.ConfirmUntranslatedLinks.loading ) {
				mw.ConfirmUntranslatedLinks.loading = true;
				mw.ConfirmUntranslatedLinks.openWhenLoaded();
			}
		}
	};

	document.addEventListener( 'click', mw.ConfirmUntranslatedLinks.onClick );
}() );
