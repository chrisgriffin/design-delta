# Changelog

design-delta was cut from its earlier, privately developed source at 0.26.0.
Entries start with the first release from this repo; `release-pr.yml` writes
each one from the Conventional Commits since the previous tag.

## [0.36.1](https://github.com/chrisgriffin/design-delta/compare/v0.36.0...v0.36.1) (2027-01-01)

### Bug Fixes

* **components:** count a prop type as read only when nothing in it is open ([4cd6843](https://github.com/chrisgriffin/design-delta/commit/4cd6843fbbd0b54623ca1d9a5369802d09e4e68a))
* **components:** follow keyof's operand through every alias, with its arguments ([82dad78](https://github.com/chrisgriffin/design-delta/commit/82dad78dbd9eba6224c38aeed26a7ad18b229a5b))
* **components:** read a union prop beside an arm that gives it no type ([dc684eb](https://github.com/chrisgriffin/design-delta/commit/dc684eb593cf2c95600bc99df59357810c823d0a))
* **components:** read keyof an interface with an unfound base as unresolved ([02b9757](https://github.com/chrisgriffin/design-delta/commit/02b9757ef610c45da7e4b6c8abe61e715fbe04f8))
* **components:** read keyof's base through intersections, helpers and generic aliases ([1893bd0](https://github.com/chrisgriffin/design-delta/commit/1893bd0175f6eeb1afd2215efcb81431f49f8097))
* **components:** stop reporting a prop type that was read as unresolved ([2336270](https://github.com/chrisgriffin/design-delta/commit/2336270b975b35a872b29c1fb3351e228d12cd86))
* **components:** test the no-type arm beside a method, and read it off one type ([44c2365](https://github.com/chrisgriffin/design-delta/commit/44c2365850e0cc2eb7ac385db230a9df8e806527))

### Code Refactoring

* **components:** bind each alias parameter to its argument or default ([6b1bcf7](https://github.com/chrisgriffin/design-delta/commit/6b1bcf71e60e28cdee21caede320c276660677dc))
* **components:** check keyof's base only where an enum is returned ([41a21fc](https://github.com/chrisgriffin/design-delta/commit/41a21fcf2a6756c90751cddce10bd63b9362880d))
* **components:** say uncompared prop types from their own function ([6ee627a](https://github.com/chrisgriffin/design-delta/commit/6ee627a47c9949d510f9d0a49fa7ac6e7e06cc96))

## [0.36.0](https://github.com/chrisgriffin/design-delta/compare/v0.35.0...v0.36.0) (2026-12-31)

### Features

* **contracts:** a part drawn for some prop values, a class left out on purpose ([d564723](https://github.com/chrisgriffin/design-delta/commit/d564723836511ff7c2cbce09a26687430a3b7b8e))
* **tokens:** match a gradient token with the CSS gradient its stops ship in ([91163c1](https://github.com/chrisgriffin/design-delta/commit/91163c149c9d2360471d3811bc14b5d3bc0d2b1c))

### Bug Fixes

* **cli:** never let the dock hook download a design-delta the project did not install ([b241996](https://github.com/chrisgriffin/design-delta/commit/b241996123e4ac676793db7ad9968afd760a3569))
* **cli:** report drift from edits the dock hook could not check once it can ([ac49cb6](https://github.com/chrisgriffin/design-delta/commit/ac49cb6c96e23732381699bc795662894f82609f))
* **contracts:** refuse an underscored declined class, map a gated node only past its own rules ([5519f4d](https://github.com/chrisgriffin/design-delta/commit/5519f4d201084fba787d77b16b4c8de09567edd9))
* **contracts:** treat any plain path under the root as a gated node's own rule ([636f476](https://github.com/chrisgriffin/design-delta/commit/636f476cedb2382ab8b084ad063963aa63c73e20))
* **deps:** override glob onto 15.0.14 or later ([da9f5bb](https://github.com/chrisgriffin/design-delta/commit/da9f5bb1fd205fb5b5faabe011beb363b087d3fa))
* **figma:** keep every committed call a shared binding file's contracts own ([42532a3](https://github.com/chrisgriffin/design-delta/commit/42532a35d31dbdbf413abeff49a0358e2680a368))
* **figma:** page the use_figma variables call and fold its mode names ([11c0ce1](https://github.com/chrisgriffin/design-delta/commit/11c0ce1679827b984e6125a12767489cfa051795))
* **figma:** render one expected for every contract a binding file shares ([2e58c76](https://github.com/chrisgriffin/design-delta/commit/2e58c766882ffde1d974bd07d4f7c517dbb830a6))
* **test:** recycle a Jest worker before it runs out of heap ([38af27c](https://github.com/chrisgriffin/design-delta/commit/38af27c9cca646f12d831d3a1320c4070bc8adb3))
* **tokens:** drop a gradient's first argument only when it is its prelude ([2acb10d](https://github.com/chrisgriffin/design-delta/commit/2acb10d138ec79820a191fb829a3fc36ef0da81c))

### Documentation

* **figma:** ship the calls that read Figma's tokens without the desktop app ([76de4fa](https://github.com/chrisgriffin/design-delta/commit/76de4fa26ce12448dcea175e375d21f472431983))
* **releasing:** say the App's merge-back is refused when it changes a workflow ([ea24cd7](https://github.com/chrisgriffin/design-delta/commit/ea24cd7410b4ba2c4b459e9e3e4fd7be1f7341ad))
* **spec:** 326 a part drawn for some prop values, a class left out on purpose ([54a24f0](https://github.com/chrisgriffin/design-delta/commit/54a24f042086e6eea498080640905890eee3b827))
* **spec:** 326 tick the tasks ([31264fa](https://github.com/chrisgriffin/design-delta/commit/31264faa8ae1b1d236c504ebb78be21691f5e978))
* **spec:** 328 gradient inside its CSS function ([34e06f5](https://github.com/chrisgriffin/design-delta/commit/34e06f531f486c20f5bd5aa67498a1380a5bc1ba))
* **spec:** 328 tick the tasks ([ea820cb](https://github.com/chrisgriffin/design-delta/commit/ea820cb372b8a88c1492cdab3717e94d58236c92))
* **spec:** add 298-config-from-npm spec, plan and tasks ([ea4afa0](https://github.com/chrisgriffin/design-delta/commit/ea4afa0db821d1d36d22019f9cb7ad2413c5721b))

### Code Refactoring

* **styles:** share the root-modifier child lookup, one class pattern ([92bf1f4](https://github.com/chrisgriffin/design-delta/commit/92bf1f48e6a096dde8d3289ba089740c7cbdf815))
* **test:** share the temp root and one npx stub in the [#317](https://github.com/chrisgriffin/design-delta/issues/317) hook test ([d26433b](https://github.com/chrisgriffin/design-delta/commit/d26433b58278da6f25e5e66dfc71db312e9c01ed))
* **tokens:** one alias-dropping return, no regex state, one gradient fixture ([5f5bde7](https://github.com/chrisgriffin/design-delta/commit/5f5bde7daf0a16edfdf4e5d038c13fef8d3459ab))

### Build System

* **deps-dev:** bump js-yaml from 4.3.2 to 4.3.3 ([84fba51](https://github.com/chrisgriffin/design-delta/commit/84fba51ee88d3be916d3ebfaa073c99b511ee2b0))
* **deps-dev:** bump minimatch from 11.0.10 to 11.0.31 ([22632ac](https://github.com/chrisgriffin/design-delta/commit/22632ac2c6e6174704e36eb862789524a7dd6510))
* **deps:** install the shared configs from npm as @chrisgriffinio/config ([d887be7](https://github.com/chrisgriffin/design-delta/commit/d887be78557cecdfeafab74c9099116e63e365db))

## [0.35.0](https://github.com/chrisgriffin/design-delta/compare/v0.34.0...v0.35.0) (2026-12-28)

### Features

* **contracts:** let a style variant declare a shadow ([#306](https://github.com/chrisgriffin/design-delta/issues/306)) ([f00d570](https://github.com/chrisgriffin/design-delta/commit/f00d570c8f774f9039f542437f04c7fec41be6b7))
* **styles:** compare a padding, margin or gap shorthand of var() tokens side by side ([#293](https://github.com/chrisgriffin/design-delta/issues/293)) ([a578fd3](https://github.com/chrisgriffin/design-delta/commit/a578fd3a69eee73b7d882c3259bf5a077da418a3))
* **styles:** compare a variant written on the root, as a data attribute or as a state's class ([#305](https://github.com/chrisgriffin/design-delta/issues/305)) ([e67a8b0](https://github.com/chrisgriffin/design-delta/commit/e67a8b0c8a83380ed9da804759e99117502adeb7))
* **styles:** let a contract bind an outline's color and width ([#294](https://github.com/chrisgriffin/design-delta/issues/294)) ([f7c3c59](https://github.com/chrisgriffin/design-delta/commit/f7c3c59156483abb2b999f3926b5a32ab466f20e))
* **styles:** report a stylesheet state or class no contract can name as unread ([#295](https://github.com/chrisgriffin/design-delta/issues/295)) ([2e31e37](https://github.com/chrisgriffin/design-delta/commit/2e31e378f4ebd6384a6e371b1d4b988e6ef8b814))

### Bug Fixes

* **cli:** read an absolute raw path as given in ingest ([#310](https://github.com/chrisgriffin/design-delta/issues/310)) ([ace3196](https://github.com/chrisgriffin/design-delta/commit/ace3196d93ef0b57432a672b81394724e1ee7f18))
* **cli:** resolve paths.snapshotDir against the root, keeping an absolute one ([#310](https://github.com/chrisgriffin/design-delta/issues/310)) ([c5c1789](https://github.com/chrisgriffin/design-delta/commit/c5c1789afb0e9c01c5e03c66f0815231d197f4e9))
* **dock:** match the wired hook path as a whole word, not a substring ([3a7074a](https://github.com/chrisgriffin/design-delta/commit/3a7074ae04031fd6a0b708b9c38d8bf56dede228))
* **dock:** stop calling the hook inactive once settings run it ([c4b6efc](https://github.com/chrisgriffin/design-delta/commit/c4b6efcb1c6d651cb443f10dc441cb94b557689b))
* **lint:** drop the join import the snapshot path no longer uses ([#310](https://github.com/chrisgriffin/design-delta/issues/310)) ([034c8c9](https://github.com/chrisgriffin/design-delta/commit/034c8c9efa42dd781df2fe8727ee667c2dd237f4))
* **scaffold:** a class a boolean prop could own is no enum's variant ([#312](https://github.com/chrisgriffin/design-delta/issues/312)) ([fef1eca](https://github.com/chrisgriffin/design-delta/commit/fef1ecaa6a3254013a0755866f00caaacd5747d1))
* **scaffold:** draft a child's base from a shared class it is styled only under ([#312](https://github.com/chrisgriffin/design-delta/issues/312)) ([b027726](https://github.com/chrisgriffin/design-delta/commit/b02772641c2b9063e265d5e0e78a91b3391de793))
* **scaffold:** draft no style variant for a class two props share ([#312](https://github.com/chrisgriffin/design-delta/issues/312)) ([da57c9a](https://github.com/chrisgriffin/design-delta/commit/da57c9a42ebf96633f4af05de6b7f24392eab072))
* **styles:** a state's class is not taken where another prop may own it ([#305](https://github.com/chrisgriffin/design-delta/issues/305)) ([1e60d3d](https://github.com/chrisgriffin/design-delta/commit/1e60d3d58228149b9c5fe1d4b84c43de7261df7b))
* **styles:** an unconditional shorthand sets its longhands, so a conditional one never fills them ([#294](https://github.com/chrisgriffin/design-delta/issues/294)) ([d25e33f](https://github.com/chrisgriffin/design-delta/commit/d25e33fa551f6f8631eace399a80e549132d3ce9))
* **styles:** read selector-unread classes and states once, in :local() and any case or prefix ([#295](https://github.com/chrisgriffin/design-delta/issues/295)) ([7045229](https://github.com/chrisgriffin/design-delta/commit/704522902681c1448cbc9ee17bd343f12f9d4dd7))
* **styles:** read when values, bare :global and interpolated selectors in selector-unread ([#295](https://github.com/chrisgriffin/design-delta/issues/295)) ([d2b0f00](https://github.com/chrisgriffin/design-delta/commit/d2b0f0092259b65266cdb5e64fccf70fa043c59e))
* **styles:** sweep a partial outline, reset its longhands, draft none, report a widened width ([#294](https://github.com/chrisgriffin/design-delta/issues/294)) ([04629e0](https://github.com/chrisgriffin/design-delta/commit/04629e0f4a3d1e90a20fa3d79966003ca3989bf6))
* **tokens:** compare numbers within float32 precision at a fourth-decimal boundary ([#314](https://github.com/chrisgriffin/design-delta/issues/314)) ([e384f06](https://github.com/chrisgriffin/design-delta/commit/e384f06d830cabe6bf2ba612455f1de22fff111a))
* **tokens:** scale the number tolerance with its unit and its size ([#314](https://github.com/chrisgriffin/design-delta/issues/314)) ([6e8d8fb](https://github.com/chrisgriffin/design-delta/commit/6e8d8fb7b375f86b5631c796c5e57245bb2d43c5))
* **verify:** carry each gating finding's advice for the dock hook ([#283](https://github.com/chrisgriffin/design-delta/issues/283)) ([7b42505](https://github.com/chrisgriffin/design-delta/commit/7b4250567dc81873a4a3a3f2372f0dadfc018304))

### Documentation

* **adr:** call ADR-001's scope rule a scope rule ([#319](https://github.com/chrisgriffin/design-delta/issues/319)) ([6d8dad4](https://github.com/chrisgriffin/design-delta/commit/6d8dad4c1d4c985c729f3fcbf8712e987c4fc7fd))
* **adr:** mark ADR-004 superseded by ADR-001 ([0707d63](https://github.com/chrisgriffin/design-delta/commit/0707d633c1011d311ea097bb3b00856c37c54e5e))
* **adr:** say v1 shipped ADR-004's registry before ADR-001 replaced it ([15b26b0](https://github.com/chrisgriffin/design-delta/commit/15b26b09654660d7174f314b18836a9b513fb77a))
* **config:** say an absolute snapshotDir is used as given ([#310](https://github.com/chrisgriffin/design-delta/issues/310)) ([7e2c62c](https://github.com/chrisgriffin/design-delta/commit/7e2c62c0cba7b76c9ad82ed9e53282c41d6a187f))
* **spec:** ADR-001 calls its scope rule a scope rule ([6c3e921](https://github.com/chrisgriffin/design-delta/commit/6c3e9217e506ef9ec1a0953825a2fdc55180606e))
* **spec:** Check a style variant written on the component's root or as a bare data attribute ([#305](https://github.com/chrisgriffin/design-delta/issues/305)) ([0e11935](https://github.com/chrisgriffin/design-delta/commit/0e11935ef44ab2dee02f39c561984c6ba7b4128a))
* **spec:** Compare a padding, margin or gap shorthand of var() tokens side by side ([#293](https://github.com/chrisgriffin/design-delta/issues/293)) ([134f714](https://github.com/chrisgriffin/design-delta/commit/134f714a13ee966a57c36b902062b1a4341c824b))
* **spec:** Let a style variant declare a shadow ([#306](https://github.com/chrisgriffin/design-delta/issues/306)) ([4be39c6](https://github.com/chrisgriffin/design-delta/commit/4be39c665aadd6e97e1c9102b3782675d1289cfb))
* **spec:** Report a stylesheet state or class no contract can name as unread ([#295](https://github.com/chrisgriffin/design-delta/issues/295)) ([4592b7d](https://github.com/chrisgriffin/design-delta/commit/4592b7dcae569d300bd4c4451718cd2f42bd28b7))
* **specs:** scaffold drafts no outline ([#294](https://github.com/chrisgriffin/design-delta/issues/294)) ([709606d](https://github.com/chrisgriffin/design-delta/commit/709606d7baa5d72fc792ac737af7ecaf076c2565))
* **specs:** spec, plan and tasks for the outline binding ([#294](https://github.com/chrisgriffin/design-delta/issues/294)) ([941e7f8](https://github.com/chrisgriffin/design-delta/commit/941e7f8fe0461e29b0f2b125a3a9397ecf0943f5))
* **spec:** tick the absolute snapshotDir tasks ([#310](https://github.com/chrisgriffin/design-delta/issues/310)) ([38f8577](https://github.com/chrisgriffin/design-delta/commit/38f85771cd40c1c719f0acec7f58f09aed9c1c3e))
* **spec:** tick the selector-unread tasks ([#295](https://github.com/chrisgriffin/design-delta/issues/295)) ([c42b925](https://github.com/chrisgriffin/design-delta/commit/c42b9256e3155fa2712d2afbe8edb7d6941e0373))
* **spec:** tick the variant selector tasks ([#305](https://github.com/chrisgriffin/design-delta/issues/305)) ([bc2821e](https://github.com/chrisgriffin/design-delta/commit/bc2821e18d8c3b90417257ecd88e53028b2f030f))
* **spec:** tick the variant shadow tasks ([#306](https://github.com/chrisgriffin/design-delta/issues/306)) ([1cfd137](https://github.com/chrisgriffin/design-delta/commit/1cfd137b41daf31d1d6577f79ca8897fe8cd6990))
* **spec:** use an absolute snapshotDir as given ([#310](https://github.com/chrisgriffin/design-delta/issues/310)) ([a0d9c7e](https://github.com/chrisgriffin/design-delta/commit/a0d9c7e878dc5ccf2318de0037d6d63d86a16d3e))
* **styles:** say a shorthand part is read as one value ([#293](https://github.com/chrisgriffin/design-delta/issues/293)) ([6787744](https://github.com/chrisgriffin/design-delta/commit/6787744db0a5ff81776efbbadcf7668db401c21e))

### Code Refactoring

* **styles:** read declaredOnly once, one outline schema def ([#294](https://github.com/chrisgriffin/design-delta/issues/294)) ([7f00023](https://github.com/chrisgriffin/design-delta/commit/7f000234b1fd0a95c178f15a14bf8b22ec5d3c67))
* **styles:** read shorthand parts in the census, sides in resolveCssFinest ([#293](https://github.com/chrisgriffin/design-delta/issues/293)) ([48da729](https://github.com/chrisgriffin/design-delta/commit/48da729846021b911f3b9177d4baa661c752d11b))
* **styles:** share element class forms and root lookup with selector-unread ([#295](https://github.com/chrisgriffin/design-delta/issues/295)) ([a91bf1b](https://github.com/chrisgriffin/design-delta/commit/a91bf1bd649e9acce24890e86671800d71e55fab))
* **styles:** variantCandidateTiers takes its props from every caller ([#305](https://github.com/chrisgriffin/design-delta/issues/305)) ([6707c29](https://github.com/chrisgriffin/design-delta/commit/6707c293f88ed1e78a67f49107764e3d075793bc))

## [0.34.0](https://github.com/chrisgriffin/design-delta/compare/v0.33.0...v0.34.0) (2026-12-26)

### Features

* **figma:** read a native EASING variable as the cubic bezier it holds ([#278](https://github.com/chrisgriffin/design-delta/issues/278)) ([e4fd75e](https://github.com/chrisgriffin/design-delta/commit/e4fd75e2e29097abe4932d1c2153dc5a966866b3))

### Bug Fixes

* **observe:** keep the page whole when a container above resizes ([#281](https://github.com/chrisgriffin/design-delta/issues/281)) ([48a8eab](https://github.com/chrisgriffin/design-delta/commit/48a8eabd478c3243241c7e305e268e12a3049b5b))
* **rendered:** judge themes by the cascade, widened slots by their carrier ([#282](https://github.com/chrisgriffin/design-delta/issues/282)) ([f872bf3](https://github.com/chrisgriffin/design-delta/commit/f872bf3ed64bf364eb58287e58246305c8f0ab98))
* **rendered:** stop four wrong answers the page checks give on real projects ([#282](https://github.com/chrisgriffin/design-delta/issues/282)) ([832fe59](https://github.com/chrisgriffin/design-delta/commit/832fe5974fd8c68d14f21a7621ae89818a420235))
* **scaffold:** leave a preprocessor's variable for a person to fill in ([#161](https://github.com/chrisgriffin/design-delta/issues/161)) ([c3b5888](https://github.com/chrisgriffin/design-delta/commit/c3b5888493d1cf13cfaf1d32d69e67bba60c2292))
* **styles:** count a mixin called with a block as bringing styles in ([#161](https://github.com/chrisgriffin/design-delta/issues/161)) ([7aa8a0f](https://github.com/chrisgriffin/design-delta/commit/7aa8a0f44e27411d809836b400dc5582d3698077))
* **styles:** group the shadow check by stylesheet, so no unreachable branch is left ([#287](https://github.com/chrisgriffin/design-delta/issues/287)) ([d78b336](https://github.com/chrisgriffin/design-delta/commit/d78b336af3915b6a6dc45d6f5dc1e403602676a3))
* **styles:** read a shared stylesheet once, key each shadow finding apart, scope --staged ([#287](https://github.com/chrisgriffin/design-delta/issues/287)) ([b73448b](https://github.com/chrisgriffin/design-delta/commit/b73448b36419f9af5e696025d94af3c22e6d3248))
* **styles:** report a box-shadow that names a color token ([#287](https://github.com/chrisgriffin/design-delta/issues/287)) ([5d7259b](https://github.com/chrisgriffin/design-delta/commit/5d7259b13a688425e53e573c7041fc4c184dc679))
* **styles:** say what a mixin or a variable sets was not checked ([#161](https://github.com/chrisgriffin/design-delta/issues/161)) ([0c70922](https://github.com/chrisgriffin/design-delta/commit/0c70922372b087b2f85082f096f7e8a71a0a062b))
* **tokens:** compare a cubic-bezier at four places on both sides; count an easing skip by its default mode ([#278](https://github.com/chrisgriffin/design-delta/issues/278)) ([9f7cdbf](https://github.com/chrisgriffin/design-delta/commit/9f7cdbfc6092845c82be6ffb7ed9b2c3de62f0d5))

### Performance Improvements

* **observe:** hide the rest of the page while the tokens change ([#281](https://github.com/chrisgriffin/design-delta/issues/281)) ([ea64bd0](https://github.com/chrisgriffin/design-delta/commit/ea64bd07e3a80775d096f607e6a129a7ee4ead38))

### Documentation

* **claude:** drop the copy of the shared test rule ([c3909c1](https://github.com/chrisgriffin/design-delta/commit/c3909c1cd3af434e1bf5eab99550fd786be3c9bb))
* **releasing:** point at the shared workflow for how npm sign-in works ([#296](https://github.com/chrisgriffin/design-delta/issues/296)) ([8dea8e9](https://github.com/chrisgriffin/design-delta/commit/8dea8e912c64b80265a3ed406cac50ac57984ed7))
* **spec:** Observe a heavy page in seconds, not two minutes ([#281](https://github.com/chrisgriffin/design-delta/issues/281)) ([10737e1](https://github.com/chrisgriffin/design-delta/commit/10737e1fcae86e2a16d8416474b872c2bd2bb08b))
* **spec:** Publish design-delta to npm with trusted publishing ([0bc48ab](https://github.com/chrisgriffin/design-delta/commit/0bc48ab8135905f02d154c11c51f6a99b5247ffd))
* **spec:** Remove every copied block of code jscpd finds ([#187](https://github.com/chrisgriffin/design-delta/issues/187)) ([a11a0a2](https://github.com/chrisgriffin/design-delta/commit/a11a0a21f9d9424d578f5c577ac3a8f85d1a2f55))
* **spec:** Say a Sass or Less variable was not checked, instead of calling it hardcoded ([#161](https://github.com/chrisgriffin/design-delta/issues/161)) ([13b03cf](https://github.com/chrisgriffin/design-delta/commit/13b03cf83a7023387a0a15eb825972677a027a5b))

### Code Refactoring

* **figma:** one easingOf for an easing's value or its reason ([#278](https://github.com/chrisgriffin/design-delta/issues/278)) ([c9b13c2](https://github.com/chrisgriffin/design-delta/commit/c9b13c2ab3397641c1f8e695b0c8f751758aa839))

## [0.33.0](https://github.com/chrisgriffin/design-delta/compare/v0.32.1...v0.33.0) (2026-12-26)

### Features

* **components:** find every component a library exports ([26b3c97](https://github.com/chrisgriffin/design-delta/commit/26b3c97cae4a7fbf3763040ed4257056874ff930))
* **components:** find what a library builds with a call ([#273](https://github.com/chrisgriffin/design-delta/issues/273)) ([4fb5834](https://github.com/chrisgriffin/design-delta/commit/4fb58342c239c7873c361a0abffb6e86f3042964))
* **dock:** let a project say a missing hook baseline means empty ([#238](https://github.com/chrisgriffin/design-delta/issues/238)) ([c582f8a](https://github.com/chrisgriffin/design-delta/commit/c582f8a9b7db74ad64872782639da0177e17017d))
* **exemptions:** let an exemption carry a last day ([33634cd](https://github.com/chrisgriffin/design-delta/commit/33634cd009b14dc7a19e8c40ffba01f53535453c))
* **init:** offer to draft the contracts, and say what was not read ([fb681ae](https://github.com/chrisgriffin/design-delta/commit/fb681aea2cb14e7494bd5c77a1058030a3dcd8bf))
* **observe:** check hover, focus, dark mode and shadows on the page ([f6a14f5](https://github.com/chrisgriffin/design-delta/commit/f6a14f5897d8de4c4aefb833b47a1c5c732a744a))
* **rendered:** read pressed, checked and disabled, and notice an edited import ([#274](https://github.com/chrisgriffin/design-delta/issues/274)) ([4545bd6](https://github.com/chrisgriffin/design-delta/commit/4545bd64197390c42d3449f31d89655c90949926))
* **scripts:** measure how much of five public design systems is read ([0353940](https://github.com/chrisgriffin/design-delta/commit/0353940ca5f35dbb8bcb98ce050e5e15b9c8a525))
* **tokens:** count a token the rendered page uses as used ([093e0b8](https://github.com/chrisgriffin/design-delta/commit/093e0b8ab15367a1bb97935d7db6f58f29af92f2))
* **tokens:** name the token a missing one was renamed to ([4b4c87e](https://github.com/chrisgriffin/design-delta/commit/4b4c87e7359cfc758eee8d965fd586234f8a59c3))

### Bug Fixes

* **codegen:** compare a shared binding file one component at a time ([733aeae](https://github.com/chrisgriffin/design-delta/commit/733aeae6bb211df904002a2523d75b6c981cf378))
* **codegen:** leave a platform's own component file out of the leftovers ([0b46bd0](https://github.com/chrisgriffin/design-delta/commit/0b46bd04a6a21bf3c8c1e12788c1a1b8cece4974))
* **codegen:** report a binding left over for a deleted component ([b4b0730](https://github.com/chrisgriffin/design-delta/commit/b4b073086ef2e00821d3cb3f67d82dc4c66be146))
* **codegen:** skip an unnamed export, and report a leftover call once ([5214837](https://github.com/chrisgriffin/design-delta/commit/5214837a84572396e5259f70fa08e6e08ac92e49))
* **components:** close the gaps in finding every exported component ([274f0cf](https://github.com/chrisgriffin/design-delta/commit/274f0cfc071bb69c9b36ecbad631583fba52070f))
* **components:** read a built component by the type beside it ([#273](https://github.com/chrisgriffin/design-delta/issues/273)) ([ed3678d](https://github.com/chrisgriffin/design-delta/commit/ed3678d81f607bd078f930dfabb4b4c331c71040))
* **dock:** give the generated hook's catch a body so it lints clean ([#238](https://github.com/chrisgriffin/design-delta/issues/238)) ([2f252df](https://github.com/chrisgriffin/design-delta/commit/2f252df582f2dd574e558251542a0839f33dd30b))
* **dock:** leave a finding's advice out of the hook's baseline ([655b52d](https://github.com/chrisgriffin/design-delta/commit/655b52d7918cf06fe9caf90eeb0574cacf32fc9b))
* **dock:** read the hook setting past a byte-order mark, as verify does ([#238](https://github.com/chrisgriffin/design-delta/issues/238)) ([5c446f3](https://github.com/chrisgriffin/design-delta/commit/5c446f38f18702491750de96ad2db8885c618305))
* **dock:** run an outside-the-project hook from CLAUDE_PROJECT_DIR ([e67dcc7](https://github.com/chrisgriffin/design-delta/commit/e67dcc74063bd42795fbc71454d380ce59ea7b08))
* **dock:** wire the generated hook through CLAUDE_PROJECT_DIR ([ab2b09b](https://github.com/chrisgriffin/design-delta/commit/ab2b09b1cd43bbaab2ef6a2e46fd29927e94d13f))
* **exemptions:** date a run in UTC when report.timeZone is not a zone ([97e4953](https://github.com/chrisgriffin/design-delta/commit/97e495320b0a90574b044fc3db8e0eb15773f640))
* five wrong answers found by running on public design systems ([8cf516b](https://github.com/chrisgriffin/design-delta/commit/8cf516b9cab91643679c683e3ec9c9c5c26d4844))
* **impact:** follow a package's own imports and name ([b9764df](https://github.com/chrisgriffin/design-delta/commit/b9764dffb047d332d2a91a8a17c6ee6dec01cdef))
* **imports:** stop at the nearest tsconfig and skip non-string path targets ([ff0ae2d](https://github.com/chrisgriffin/design-delta/commit/ff0ae2d5c43b2577ec9eaac3a2775e51041e5cb5))
* **ingest:** write no snapshot when no raw file could be read ([57f90ac](https://github.com/chrisgriffin/design-delta/commit/57f90ac830a4f735d2825272bc7b085297dd63f6))
* **init:** point $schema at the installed schema from a subfolder ([327cdb1](https://github.com/chrisgriffin/design-delta/commit/327cdb10332fc0ede8094230df58a556b5d75825))
* **observe:** notice an edit to a shared stylesheet or the tokens ([b36532b](https://github.com/chrisgriffin/design-delta/commit/b36532b8c6ac17858d4f02fea8dd63ac4014bdb5))
* **observe:** read a state's retokened styles, keep the others when one fails ([458e88f](https://github.com/chrisgriffin/design-delta/commit/458e88f150296016b5a21ba04b1adf8b82d4d568))
* **observe:** report an unreadable stylesheet instead of crashing ([ac2d60e](https://github.com/chrisgriffin/design-delta/commit/ac2d60e6d37bae93944a26240ca55fc10cae4399))
* **peer:** fall back when the Plug'n'Play runtime cannot load ([c1f1132](https://github.com/chrisgriffin/design-delta/commit/c1f1132e465bc4846cb837644b82b0f86098084b))
* **peer:** load TypeScript and Playwright from a Plug'n'Play project ([c5bdcc2](https://github.com/chrisgriffin/design-delta/commit/c5bdcc2c6357eb3c78dfea399a1b7191da379985))
* **rendered:** count every custom property the page's CSS reads ([bf60294](https://github.com/chrisgriffin/design-delta/commit/bf60294d2dee6f558688e11e9bd3d606610c20f8))
* **rendered:** drop a saved used list once any component changes ([7dcdfd4](https://github.com/chrisgriffin/design-delta/commit/7dcdfd417e8be9dba2f516e5bd75c2db4b32e653))
* **rendered:** judge pressed against hover, read each radio of a group, accept an old observation ([#274](https://github.com/chrisgriffin/design-delta/issues/274)) ([0400ce8](https://github.com/chrisgriffin/design-delta/commit/0400ce8f3b52b8a098473edddc77f4b66d371704))
* **scripts:** count class components and credit the read share by name ([65b3d6d](https://github.com/chrisgriffin/design-delta/commit/65b3d6dcf5e4866d983b2286d0a410785c9f6535))
* **scripts:** keep the public systems out of the shared temp folder ([9777e8e](https://github.com/chrisgriffin/design-delta/commit/9777e8e0f272bff8e8ef08831a30d69113b74cbe))
* **styles:** report a contract that binds a token that is gone ([2dd526e](https://github.com/chrisgriffin/design-delta/commit/2dd526e4d62ac6318badef97ae231494560615d1))
* **tokens:** answer every mode of a gone token and record composite parts ([81dbc00](https://github.com/chrisgriffin/design-delta/commit/81dbc003e0ea9048d5700e6d812a4b286481aa65))
* **tokens:** compare a variable's modes with the modes its code token carries ([#255](https://github.com/chrisgriffin/design-delta/issues/255)) ([8196a79](https://github.com/chrisgriffin/design-delta/commit/8196a79fa0bc938b196c85fbe4702b760e5ff34d))
* **tokens:** never treat a matched own-mode variable as coverage, and multiply opacity along an alias chain ([#255](https://github.com/chrisgriffin/design-delta/issues/255)) ([39a93bf](https://github.com/chrisgriffin/design-delta/commit/39a93bf6ea7ddde323dc0bfbb7e531bc78b00369))
* **tokens:** read a bound opacity in its mode, and name a variable's default mode ([#255](https://github.com/chrisgriffin/design-delta/issues/255)) ([dc81ec6](https://github.com/chrisgriffin/design-delta/commit/dc81ec691f270ab696088e279db0c80bed18a544))

### Documentation

* **adapter:** say listComponents reports a file it cannot read ([d6726b5](https://github.com/chrisgriffin/design-delta/commit/d6726b541cd4f8c693cc4a5f8207be3988761002))
* **skill:** tell adopt to decline init's drafting where init runs ([1c996c5](https://github.com/chrisgriffin/design-delta/commit/1c996c508013fc8fa80ea1c921cb12ee8edb075d))
* **spec:** Check hover, focus, dark mode and shadows ([#256](https://github.com/chrisgriffin/design-delta/issues/256)) ([c6a68c2](https://github.com/chrisgriffin/design-delta/commit/c6a68c283cdf6347114e2651e728376406df8366))
* **spec:** count a token the rendered page uses as used ([#245](https://github.com/chrisgriffin/design-delta/issues/245)) ([ce69039](https://github.com/chrisgriffin/design-delta/commit/ce690398acc38f2e2ac7103ece10bf9e2d50c095))
* **spec:** Find every component a library exports ([#251](https://github.com/chrisgriffin/design-delta/issues/251)) ([9d9e6d5](https://github.com/chrisgriffin/design-delta/commit/9d9e6d5246d41b2c92f8bbc854cdc9d209193fff))
* **spec:** Find the components a library builds with a call ([#273](https://github.com/chrisgriffin/design-delta/issues/273)) ([2afcd56](https://github.com/chrisgriffin/design-delta/commit/2afcd564b6f2b3b927b1ca58f06e678b58bb5035))
* **spec:** let a project tell the dock hook a missing baseline means empty ([87e6b97](https://github.com/chrisgriffin/design-delta/commit/87e6b97d35a2d07f4877775cf6ed0c1adc6f13ac))
* **spec:** let an exemption carry a last day ([#249](https://github.com/chrisgriffin/design-delta/issues/249)) ([62a1864](https://github.com/chrisgriffin/design-delta/commit/62a1864c3de9e46a6a29a705f3454b2f584f267d))
* **spec:** Measure how much of a real design system the engine reads ([#262](https://github.com/chrisgriffin/design-delta/issues/262)) ([aec0285](https://github.com/chrisgriffin/design-delta/commit/aec0285dfecdb1d84dd2ba781f537abce8bcdccd))
* **spec:** Name the token a missing one was renamed to ([#252](https://github.com/chrisgriffin/design-delta/issues/252)) ([029ae0a](https://github.com/chrisgriffin/design-delta/commit/029ae0aa4acc96a3a6e1d2f4d8b667f8f41700fd))
* **spec:** Offer to draft the contracts in init ([#261](https://github.com/chrisgriffin/design-delta/issues/261)) ([ac0d0dd](https://github.com/chrisgriffin/design-delta/commit/ac0d0ddfd025e67ffbbecfe6f01c4fec20460752))
* **spec:** Read pressed, checked and disabled, and notice an edited import ([#274](https://github.com/chrisgriffin/design-delta/issues/274)) ([dc93dbe](https://github.com/chrisgriffin/design-delta/commit/dc93dbeffbd5a557fadea7b6c4b4991f9aacba5d))

### Code Refactoring

* **dock:** simplify the missing-baseline setting and its tests ([#238](https://github.com/chrisgriffin/design-delta/issues/238)) ([5808f99](https://github.com/chrisgriffin/design-delta/commit/5808f9947aff24ab0d80d2a1f145c58de1ccfcf3))
* **tokens:** read a token in a mode through one helper ([#255](https://github.com/chrisgriffin/design-delta/issues/255)) ([78e8245](https://github.com/chrisgriffin/design-delta/commit/78e82457f9f0b4185dad476aa4691d0d4d0711f8))

## [0.32.1](https://github.com/chrisgriffin/design-delta/compare/v0.32.0...v0.32.1) (2026-12-25)

### Bug Fixes

* **audit:** read contracts' design files on a tokens-only run ([9e65c25](https://github.com/chrisgriffin/design-delta/commit/9e65c25b5c8f1a3c69495a3772ddfde0c1016bbb))
* **dock:** find the hook's root from the path it was run by ([35abb06](https://github.com/chrisgriffin/design-delta/commit/35abb062dbdfc22ec3a9c7d694effaf2d1c41dad))
* **dock:** record the hook baseline before the first edit ([f1f05e7](https://github.com/chrisgriffin/design-delta/commit/f1f05e71a33ae01b44c2c6571da7f0b12742f11b))
* **dock:** run the generated hook from the project root ([126feb0](https://github.com/chrisgriffin/design-delta/commit/126feb09c03eb9f7ec34788ff076c701bedf89a7))
* **verify:** say to name a design file when a provider has none to gather ([fdcc617](https://github.com/chrisgriffin/design-delta/commit/fdcc617bb7e84a4ac0208cabfa297b8481446f70))
* **verify:** word the no-file advice for a contract with no full address ([aac9880](https://github.com/chrisgriffin/design-delta/commit/aac988020fc980d186b4ffd7580d3fb67c582ba3))

## [0.32.0](https://github.com/chrisgriffin/design-delta/compare/v0.31.0...v0.32.0) (2026-12-25)

### Features

* **action:** working-directory, counts and score outputs, job summary, SHA pin ([51f4ce2](https://github.com/chrisgriffin/design-delta/commit/51f4ce22ecb3daf5ae232d68753244d5acb1ae89))
* **config:** accept a list of style suffixes ([fcbca24](https://github.com/chrisgriffin/design-delta/commit/fcbca24c3378bbc108dbaabdd0c4035984b1b1f8))
* **dock:** write a design-delta section into AGENTS.md ([337658e](https://github.com/chrisgriffin/design-delta/commit/337658ecb2631a3df75f41d04cd729aa33e17798))
* **mcp:** ship server.json and mcpName for the MCP registry ([949692d](https://github.com/chrisgriffin/design-delta/commit/949692d9d1f756f47c794188f62205d5f3e07417))
* **observe:** save which tokens move each rendered style ([#221](https://github.com/chrisgriffin/design-delta/issues/221)) ([02fd6f5](https://github.com/chrisgriffin/design-delta/commit/02fd6f5471b95a568fb350bd2249c69c5232f10c))
* **report:** place SARIF results on the file a finding came from ([efd8777](https://github.com/chrisgriffin/design-delta/commit/efd8777af4d60d4a815fdc363e8e0715895d4e38))
* **skills:** install the skills as a Claude Code plugin from this repo ([7cb6e0b](https://github.com/chrisgriffin/design-delta/commit/7cb6e0b9591903e23ef8adf138e71e739f0aa24f))
* **styles:** report a component whose styling was not read ([08440fc](https://github.com/chrisgriffin/design-delta/commit/08440fce8dd891f5a2dbf302833ea3eca5d0d197))
* **styles:** report hardcoded values seen in the rendered page ([#221](https://github.com/chrisgriffin/design-delta/issues/221)) ([7d9041a](https://github.com/chrisgriffin/design-delta/commit/7d9041a1a1ccc7b7f469ce76e209c87579e7fa41))
* **tokens:** warn when a var is used only with a fallback and never declared ([489c490](https://github.com/chrisgriffin/design-delta/commit/489c490b8f60d081f8fd8f983cca5e3cf20c6391))

### Bug Fixes

* **action:** emit counts.exempted from verify and read older payloads ([f188434](https://github.com/chrisgriffin/design-delta/commit/f188434cf4e92534ab4294cbfc475df1c8531173))
* **anatomy:** fold an unresolved position as unresolved, not a component ([baecbd9](https://github.com/chrisgriffin/design-delta/commit/baecbd9d8e468bb8ee055600701cbafab731f83b))
* **anatomy:** keep lowercase tags literal and draft variant-only styles ([fd9a867](https://github.com/chrisgriffin/design-delta/commit/fd9a8677b16977676669315bacbf6573a756dada))
* **anatomy:** map every SVG and XML attribute React renames to its DOM name ([62709cf](https://github.com/chrisgriffin/design-delta/commit/62709cf685c940ea3a9f9ca11d2fbe6f3a672124))
* **anatomy:** raise no error on correct markup ([508d744](https://github.com/chrisgriffin/design-delta/commit/508d744632ed8fd8ca669d9c44673721d3a0ad2a))
* **anatomy:** read a non-component-shaped tag value as unresolved ([1a43c0f](https://github.com/chrisgriffin/design-delta/commit/1a43c0f5eefe7e57a9858e1ad99eecb97ce68eb6))
* **anatomy:** read a tag held in a prop as unresolved ([9d5e1cc](https://github.com/chrisgriffin/design-delta/commit/9d5e1cc5421e158dbd88d2d9c7e902db9bc4f576))
* **anatomy:** read tag bindings through type-only wrappers and name attributes by namespace ([0e156cb](https://github.com/chrisgriffin/design-delta/commit/0e156cbffda7378bef436c2d302e3bb046c582e0))
* **anatomy:** read unfollowed and aliased tag bindings, lower-case aria/data on HTML ([8060e3c](https://github.com/chrisgriffin/design-delta/commit/8060e3cfe4a3faac1fc1f6d912de71c155ad02d1))
* **anatomy:** scope names lexically and keep scaffold notes out of styles ([1388e21](https://github.com/chrisgriffin/design-delta/commit/1388e2114558f8027822996183a1ef44695dafd0))
* **ci:** grant the evaluator gate checks: read ([3a3ab78](https://github.com/chrisgriffin/design-delta/commit/3a3ab781c00a100311e0d8a68236ad11453c08ea))
* **ci:** the gate stub names the gate job's five grants ([9db14f4](https://github.com/chrisgriffin/design-delta/commit/9db14f44cc807f1851037fbcdda878d3c145b707))
* **codegen:** render prop keys that are not binding names as valid Code Connect ([c0c0070](https://github.com/chrisgriffin/design-delta/commit/c0c00708ce5989b020460ca0e89266f2a2944211))
* **config:** remove resolveCode and DEFAULT_CODE, which only a test called ([a0af9cf](https://github.com/chrisgriffin/design-delta/commit/a0af9cf65309b56aef672c4eb752481076599c1b))
* **contracts:** keep a root-equivalent code path declared as `.` ([c987da0](https://github.com/chrisgriffin/design-delta/commit/c987da007db62f41bc8da36739007e890f30e43e))
* **contracts:** resolve the contracts folder from the config's folder ([6450e89](https://github.com/chrisgriffin/design-delta/commit/6450e89286053bef6a9d4c00e8ce6b1851b88dab))
* **core:** key an exemption subject without collisions, per part ([9b150e7](https://github.com/chrisgriffin/design-delta/commit/9b150e7515725bbdd9fe49fd535f739342c5d712))
* **core:** narrow an exemption to the part of the entity its finding is about ([b1f9cc3](https://github.com/chrisgriffin/design-delta/commit/b1f9cc30bbc42daabfadd06723c1fd469f1ca391))
* **deps:** bump jest to 30.5.2 so no dependency pins glob@7 ([ab10010](https://github.com/chrisgriffin/design-delta/commit/ab10010f374e6bcf1c08babda8b132a641f8e1f7))
* **deps:** resolve cross-spawn to 7.1.2 to clear the critical dev advisory ([e045662](https://github.com/chrisgriffin/design-delta/commit/e045662b471f9e490dd9b4db88444e6d5c22a6ad))
* **deps:** upgrade @terrazzo/parser and token-tools to 2.11.0 ([002112f](https://github.com/chrisgriffin/design-delta/commit/002112f7a19a284f7c855a8474504f01466e4ef4))
* **dock:** block only on new drift and fail loudly when verify cannot run ([1a0ef19](https://github.com/chrisgriffin/design-delta/commit/1a0ef19d1116ba49b985cadf5e788994c3d8de2e))
* **dock:** key the hook baseline per finding and keep it through partial runs ([98d1501](https://github.com/chrisgriffin/design-delta/commit/98d1501de9f3c037ca4bd0b2aa7d866032cc458d))
* **dock:** match AGENTS.md markers as whole lines; no re-run advice for broken alone ([227f1cd](https://github.com/chrisgriffin/design-delta/commit/227f1cd2bc9cf7c7363f9861848ac500a6060cd1))
* **dock:** write each Markdown template paragraph on one line ([cd5b642](https://github.com/chrisgriffin/design-delta/commit/cd5b642c1fbce70cd2d603584c376164c8a445d1))
* **figma:** ingest the design tool's responses as they are returned ([8fd8210](https://github.com/chrisgriffin/design-delta/commit/8fd82104ccc8728fae639749f6f140e1ebaf76e9))
* **figma:** unwrap a failed run with no result, keep a null option list ([2239f0d](https://github.com/chrisgriffin/design-delta/commit/2239f0d03ebb6b365b0b90d0531ce81afdd7a109))
* **init:** measure the prefix majority on emittable tokens and the configured paths ([e50f70c](https://github.com/chrisgriffin/design-delta/commit/e50f70c3717ae06aa8ac421c15bec8aba83ff09c))
* **init:** suggest a prefix tokens declare, write what was shown, keep a config it cannot parse ([931dbf8](https://github.com/chrisgriffin/design-delta/commit/931dbf8ce9bf5cb4c61e0489880f4b960e7b2096))
* **mcp:** answer from the current config and report what is wrong ([b2e68be](https://github.com/chrisgriffin/design-delta/commit/b2e68be47472d02242974a6c9a128a0d580b4aed))
* **mcp:** serve a duplicate-id contract as invalid and page get_impact and get_movers ([be0feaa](https://github.com/chrisgriffin/design-delta/commit/be0feaa36a41f0294b6103436a6441212fc64584))
* **paths:** normalize `./` to the same empty path as `.` ([e9ee594](https://github.com/chrisgriffin/design-delta/commit/e9ee5945a72d21916524451c7120d16022512aa3))
* **react:** hold one project's parsed files at a time ([e2862c2](https://github.com/chrisgriffin/design-delta/commit/e2862c28b9a5642a30e2e48e9697d52e25d3dae2))
* **react:** hold one project's parsed files at a time ([0df6cfb](https://github.com/chrisgriffin/design-delta/commit/0df6cfba24c34f182bf03030e93fe977fbf042d9))
* **react:** keep numeric cva keys as numbers and each export's own props type ([3efd107](https://github.com/chrisgriffin/design-delta/commit/3efd107bab8eb6b1bcd52fd6724a4844ccaf7f1b))
* **react:** skip a file the styling census cannot stat ([dcf96d6](https://github.com/chrisgriffin/design-delta/commit/dcf96d6fd01c875a7508accf6480a216a5a5dcad))
* **rendered:** resolve the project's driver first and keep unchecked bindings honest ([2c61260](https://github.com/chrisgriffin/design-delta/commit/2c61260215f38d0ae30b3eb0b82eeac1c5bfe5ec))
* **report:** drop the unreachable locations default in sarifFile ([bb7e364](https://github.com/chrisgriffin/design-delta/commit/bb7e3644e0bccf470c899a9c5986aa7cb9cc5c1e))
* **report:** normalize finding files without a data-less branch ([4f01899](https://github.com/chrisgriffin/design-delta/commit/4f0189924b8ddf3c3aaada85749fe8c169644af5))
* **report:** place every SARIF token, path and lint finding on a real file ([c798715](https://github.com/chrisgriffin/design-delta/commit/c798715d258503c3c68e5240f535a1bbcf271c48))
* **report:** put token lint and subfolder projects on the right SARIF file ([0876f6a](https://github.com/chrisgriffin/design-delta/commit/0876f6ac07db8ea7613919fbf1b0fb0ab9392fbe))
* **scaffold:** fall through a style suffix whose path does not read ([42b9c0d](https://github.com/chrisgriffin/design-delta/commit/42b9c0df5fc66b7ed846d3233ee464ece7e697d1))
* **scaffold:** write only contracts that validate, and accept real prop names and token ids ([6a212b4](https://github.com/chrisgriffin/design-delta/commit/6a212b4efa3e8b9a0e9955d1aca3ef3d0da0a35d))
* **score:** score only what was checked ([43e5c98](https://github.com/chrisgriffin/design-delta/commit/43e5c98e617ae2b58c3a1757bffce33e9d8aa333))
* **sources:** apply the case rule only to the name an importer receives ([d52053f](https://github.com/chrisgriffin/design-delta/commit/d52053faaae4a9f2e8002d5918ba83ffee605b54))
* **sources:** choose and name a component only by what the module exports ([6c4911b](https://github.com/chrisgriffin/design-delta/commit/6c4911b7939f285707a835bbe5bda6654c393a5c))
* **sources:** count a partly read style root as unseen and name a tokens walk problem ([79fcdf5](https://github.com/chrisgriffin/design-delta/commit/79fcdf51e348d8468528764256581d95aaa5d8ff))
* **sources:** find the contracted component and its props in common React shapes ([9799ad6](https://github.com/chrisgriffin/design-delta/commit/9799ad6b2b5f5b9030f3867925bd0dd74e663cc5))
* **sources:** one CSS tokenizer for strings, url(), comments, at-rules and names ([8663d57](https://github.com/chrisgriffin/design-delta/commit/8663d57447ca612185ee381e370b2a0ac5ffb371))
* **sources:** read a declaration boundary from the nearest real character ([ba0aaa0](https://github.com/chrisgriffin/design-delta/commit/ba0aaa048ae1d25d2dff90c965d327ddb8731057))
* **sources:** skip regex literals and concatenated names in a script ([e34a483](https://github.com/chrisgriffin/design-delta/commit/e34a4833891b38d46ce596b09669c3a6e6c61ba1))
* **sources:** take only the titled component, and agree on it everywhere ([8333b77](https://github.com/chrisgriffin/design-delta/commit/8333b776cc89b347321274cd0881108e65dcd2ed))
* **sources:** walk once, skip node_modules and dot-directories, and report read failures ([bbe2151](https://github.com/chrisgriffin/design-delta/commit/bbe215146baeb8e908359ba01aab91a7c591a893))
* **spec:** run the 107 Runnable line through npm test ([1f16eca](https://github.com/chrisgriffin/design-delta/commit/1f16eca8dc4ab3d91c2f2fbaec96389cd7f3fc92))
* **styles:** bind map items and pass-through helpers by binding, and name an off raw-value rule ([5bb60ff](https://github.com/chrisgriffin/design-delta/commit/5bb60ffe8e53d31acc961f6591895c5537430bb1))
* **styles:** judge every drawn border side, and never read an unread page as clean ([#221](https://github.com/chrisgriffin/design-delta/issues/221)) ([263e74c](https://github.com/chrisgriffin/design-delta/commit/263e74cc8f8b50dfe89e9e7adb5ef4b8e4b1b399))
* **styles:** resolve pass-through styling by binding, and grade only compared styles ([a43243b](https://github.com/chrisgriffin/design-delta/commit/a43243bf02fd459d2ac55bea9b697fe5cff7a488))
* **test:** check coverage only on the full run, so one test file exits on its tests ([ff537ec](https://github.com/chrisgriffin/design-delta/commit/ff537ec23823faf6b38c742bf6766f4abc3cf4fe))
* **test:** load the full-run config when another tool's flags fail Jest's parse ([bce151f](https://github.com/chrisgriffin/design-delta/commit/bce151faa70f378836047957b0c03ec364ac1017))
* **tiers:** match a tier name's singular when lint.tiers is plural ([c2b16e0](https://github.com/chrisgriffin/design-delta/commit/c2b16e03813dbcbddf2f0a5a8e46e26ec299531a))
* **tiers:** say a tier name matches with or without one trailing s ([8570805](https://github.com/chrisgriffin/design-delta/commit/857080529d1f4bd6c22ea070ef4357c6b4be7833))
* **tokens:** compare a bare number on a scale the token or the project fixes ([fb03e36](https://github.com/chrisgriffin/design-delta/commit/fb03e36f8266481b7e80ae60df0e90feca2035c0))
* **tokens:** exclude only a bad leaf and compare equal values as equal ([687d7cd](https://github.com/chrisgriffin/design-delta/commit/687d7cd8145e2846e06359e08c27ee2588681d0a))
* **tokens:** fold a $root token's sibling-mode-set alias like a leaf's ([0d8f78c](https://github.com/chrisgriffin/design-delta/commit/0d8f78c7aa40073d1556bbd12ebdb4fc638cbfef))
* **verify:** fail when the run checked nothing ([31a7a7d](https://github.com/chrisgriffin/design-delta/commit/31a7a7d1b99fd2a755c8e2cbb728346885fac13d))
* **verify:** keep an absolute reportDir in decide, and skip no extractor on zero files ([cb4c75f](https://github.com/chrisgriffin/design-delta/commit/cb4c75f9669bdf6150166a968e2453e73b7109c7))
* **verify:** read the audit's exempted count directly ([2c714db](https://github.com/chrisgriffin/design-delta/commit/2c714db3e1f63fd598e5dab11106c4406de0651a))

### Performance Improvements

* **react:** parse each source file once per audit ([cd0441f](https://github.com/chrisgriffin/design-delta/commit/cd0441fc28925fc0a05c3106428ab33644463f3c))
* **react:** parse each source file once per audit ([cc5bbf6](https://github.com/chrisgriffin/design-delta/commit/cc5bbf645288c55666527085b5e52bf5f7e48b53))
* **react:** read a component's styling from the shared parse ([1701050](https://github.com/chrisgriffin/design-delta/commit/1701050216bac43c097c33f05f30bad43c50cf29))
* **react:** read a component's styling from the shared parse ([1a7f4ec](https://github.com/chrisgriffin/design-delta/commit/1a7f4ec34c19d8cbca8da5e21cf5f73c581175df))

### Documentation

* **adr:** ADR-007, styles are also checked in the rendered page ([#221](https://github.com/chrisgriffin/design-delta/issues/221)) ([5af97e1](https://github.com/chrisgriffin/design-delta/commit/5af97e18e3649d4c22c11b305f612df0ababfe86))
* **adr:** say ADR-002's variant-keyed anatomy shipped ([400c1bd](https://github.com/chrisgriffin/design-delta/commit/400c1bdd00ec0044f7299626cd8953b7fca305e5))
* **architecture:** name scripts/write-or-check.mjs ([cbb7921](https://github.com/chrisgriffin/design-delta/commit/cbb7921e284875ab2a08a0be2ec26a9a2dbed97c))
* **ci:** say a red test_22 no longer blocks once it leaves the ruleset ([e2a7d53](https://github.com/chrisgriffin/design-delta/commit/e2a7d53cb7b4ef82682674aa7c6b95991c4815bd))
* **cli:** match staged rules, movers, snapshot hashes, gather scope and design.options to the code ([346a874](https://github.com/chrisgriffin/design-delta/commit/346a87487df4f75fc3fbec46c35e9b896408ecea))
* drop predecessor-repo issue numbers from comments, test names and docs ([110543c](https://github.com/chrisgriffin/design-delta/commit/110543c5532de5d151d7ce4d76e5c765c82319f5))
* link the README and the npm package to the project page ([58b03f9](https://github.com/chrisgriffin/design-delta/commit/58b03f905ef40cdb48315b5125a5a9f14db6b31c))
* match testing, architecture and provider docs to the CI gate and the tree ([01ebc59](https://github.com/chrisgriffin/design-delta/commit/01ebc594feaf46fe294b784e1ca30088d7daa0a1))
* name issue-filing.md where CLAUDE.md pointed at the retired conventions doc ([ff740fb](https://github.com/chrisgriffin/design-delta/commit/ff740fbc6e560dde5c3f4f2d5e10cbae90b5c0c8))
* **react:** name the readers that share a parse ([19537da](https://github.com/chrisgriffin/design-delta/commit/19537da778a0b9eb8fd92bdc8d8590b8d8db4fe6))
* **react:** name the readers that share a parse ([b46c4f7](https://github.com/chrisgriffin/design-delta/commit/b46c4f7fe6882053fa66edbc2b98ec8ee8ce5b68))
* **readme:** fix skill names, decide routing and the verify note ([d47be48](https://github.com/chrisgriffin/design-delta/commit/d47be48dfc30bf78b107e78b136d67c084ce7218))
* **readme:** rewrite the README shorter and in plain words ([9264b4c](https://github.com/chrisgriffin/design-delta/commit/9264b4cf246e377f4a014748016f5cffbfaad44f)), closes [#104](https://github.com/chrisgriffin/design-delta/issues/104)
* rendered styles, observe and the new rules ([#221](https://github.com/chrisgriffin/design-delta/issues/221)) ([9664c88](https://github.com/chrisgriffin/design-delta/commit/9664c889e07eead223d62b25284899885b7c1310))
* reword the predecessor-repo [#117](https://github.com/chrisgriffin/design-delta/issues/117) and [#88](https://github.com/chrisgriffin/design-delta/issues/88) citations the grep missed ([37298d3](https://github.com/chrisgriffin/design-delta/commit/37298d319e80bb2b432c3327210b49fa817cd277))
* say the README reads a saved design snapshot and new skills need dock again ([154c11b](https://github.com/chrisgriffin/design-delta/commit/154c11b73a5243b23d356435038050244a518fdc))
* say the workflow stubs call their bodies at develop, not v1 ([992bddb](https://github.com/chrisgriffin/design-delta/commit/992bddbb0fb61fcfae83be79ace83cea21dca1b5))
* say what the score covers and what unread styling reports ([5481cd9](https://github.com/chrisgriffin/design-delta/commit/5481cd9bc3d8dbcf828e5f3f12c0df5e32ce8bb8))
* **spec:** 154 action outputs, working-directory, summary and pin ([739a235](https://github.com/chrisgriffin/design-delta/commit/739a235e04252b222c5eae4b43063c1ffba2d3c8))
* **spec:** a project can use more than one style suffix ([61ae4f3](https://github.com/chrisgriffin/design-delta/commit/61ae4f3ccb84037d8a4a8aef32c7329eaaeb74ee))
* **spec:** an audit parses each source file once ([#217](https://github.com/chrisgriffin/design-delta/issues/217)) ([8eb89a9](https://github.com/chrisgriffin/design-delta/commit/8eb89a9474a08fe6da4923fcfe43ec14d26c232a))
* **spec:** an audit parses each source file once ([#217](https://github.com/chrisgriffin/design-delta/issues/217)) ([f16089b](https://github.com/chrisgriffin/design-delta/commit/f16089b3ac006574ce6c02b74fd2e02414532bdd))
* **spec:** code comments, test names and docs cite no issue number from the predecessor repository ([9a516dd](https://github.com/chrisgriffin/design-delta/commit/9a516dd29b3562d4501376405ff1d8eb983e8959))
* **spec:** give the owner every CLAUDE.md in CODEOWNERS ([a9573c9](https://github.com/chrisgriffin/design-delta/commit/a9573c976ad42abe458e496ded5d48f53e649c17))
* **spec:** narrow CODEOWNERS to the paths that wait for the owner ([b2f2433](https://github.com/chrisgriffin/design-delta/commit/b2f2433993fab74a0cf9fbb9784759bfa130cee6))
* **spec:** point CLAUDE.md at the laid docs that hold the conventions rules ([27ae421](https://github.com/chrisgriffin/design-delta/commit/27ae4212a7dc576f9ac1b065dcc18e15f877f479))
* **spec:** rewrite the README shorter and in plain words ([1fa1696](https://github.com/chrisgriffin/design-delta/commit/1fa1696aab320e2325c15adfe15e0ba89a819582))
* **specs:** spec, plan and tasks for 100% coverage ([e35ef77](https://github.com/chrisgriffin/design-delta/commit/e35ef772b3752c75d0654ac5b7404d878874d35f))
* **spec:** the gather --tokens block runs each case once ([3f762ca](https://github.com/chrisgriffin/design-delta/commit/3f762ca37a1aaf14da052cb3e28041986196a9e5))
* **spec:** the health score covers only what was checked ([#216](https://github.com/chrisgriffin/design-delta/issues/216)) ([90b0b0b](https://github.com/chrisgriffin/design-delta/commit/90b0b0b648587e6e05c697eecc020f9908891f30))
* **spec:** the README and the npm package link to the project page ([f643244](https://github.com/chrisgriffin/design-delta/commit/f6432449a85d82b7991cb2fe3c5437fccd8536fe))
* **spec:** the README says the tool reads a saved snapshot of the design file, and that a skill new in a release needs dock run again ([6b9928d](https://github.com/chrisgriffin/design-delta/commit/6b9928d13ced967b7754fd36b759b33253cf0909))
* **spec:** The repo installs with no critical npm advisory ([e828cc3](https://github.com/chrisgriffin/design-delta/commit/e828cc3b23cc3b26363ee7a3cac86e4665db6084))
* **spec:** the workflow-timeouts test checks .yaml files and refuses a non-positive timeout ([d7122a2](https://github.com/chrisgriffin/design-delta/commit/d7122a209f6b4a168a78f347c127b74ddacaa1ca))
* **spec:** the workflow-timeouts test states only reasons that are true now that the repo ships js-yaml ([de6b690](https://github.com/chrisgriffin/design-delta/commit/de6b690601adad599a26f3d1cba27816a9b776e4))
* split the README's dock sentence in two ([f642f39](https://github.com/chrisgriffin/design-delta/commit/f642f3923ea0d1145f8a29fcc36957172e14631e))

### Code Refactoring

* **audit:** name the in-scope contracts for what they are ([4058cd4](https://github.com/chrisgriffin/design-delta/commit/4058cd4b61af97cb2bd6dc34bbaeca176d1bd700))
* **scaffold:** pick the style suffix by file, then census once ([50e5725](https://github.com/chrisgriffin/design-delta/commit/50e572501ad779f15d4bd35a88d597b55d08db21))
* **scripts:** make the CI scripts importable and cover them to 100% ([d0b8feb](https://github.com/chrisgriffin/design-delta/commit/d0b8feb66db874fb4574487553b5d8923e73a401))
* share the copied code in src/ and scripts/ ([21d115e](https://github.com/chrisgriffin/design-delta/commit/21d115e268bb4a27c043fac3146febb2b4954d31))
* **sources:** one loader for optional peers ([fe7fcec](https://github.com/chrisgriffin/design-delta/commit/fe7fcec19f4180c71b0eec2db508e83c1e1b428c))

## [0.31.0](https://github.com/chrisgriffin/design-delta/compare/v0.30.0...v0.31.0) (2026-12-02)

### Features

* **tokens:** default token tiers, and an unused component token is an error ([ad3e015](https://github.com/chrisgriffin/design-delta/commit/ad3e015e35db362eb239390da4286017509f70d0))

### Bug Fixes

* **adr:** drop ADR-001's unresolvable issue numbers and restore the spec's contract ([d1f8e95](https://github.com/chrisgriffin/design-delta/commit/d1f8e9555e65ad4a46474df4b08c1fd550d50259))
* **tokens:** an off component rule hands tokens back to the older rules ([c8590fd](https://github.com/chrisgriffin/design-delta/commit/c8590fdb12c1383f42e02a2b5850ca8e6fb9531b))
* **tokens:** keep unused primitive and semantic tokens at review ([862e175](https://github.com/chrisgriffin/design-delta/commit/862e1756591435c90829b45c879cb24f7696c3b4))

### Documentation

* **adr:** drop ADR-001's issue citations that do not exist here ([e68a131](https://github.com/chrisgriffin/design-delta/commit/e68a131fa9d5eabdced2e637c57e38bc83c565eb))
* **adr:** report D16's two held-back items as landed ([b792ac0](https://github.com/chrisgriffin/design-delta/commit/b792ac0ff5ab55710726f0ba5c649ea4e0c922eb))
* fix the spike's ADR-001 quote and scope the spec's file rule ([01fec1b](https://github.com/chrisgriffin/design-delta/commit/01fec1bc150b934f3eb28a50f1ac437d7003feab))
* **spec:** ADR-001 cites no issue number that does not resolve in this repository ([6c07e87](https://github.com/chrisgriffin/design-delta/commit/6c07e8729912c20aab0dd1e18f550cb7be597696))
* **spec:** ADR-001 D16 stops presenting two landed items as outstanding ([0c65239](https://github.com/chrisgriffin/design-delta/commit/0c65239d502db02c991271ed3a0ce703dec17e98))
* **spec:** narrow D16 scope to its own two citations after analyze ([df7d2f5](https://github.com/chrisgriffin/design-delta/commit/df7d2f505cf8ee995fad9c1a96398ccfdba77e16))
* **spec:** reviewer checklist for the D16 status correction ([5b61427](https://github.com/chrisgriffin/design-delta/commit/5b61427b4e6640f35641212454fbb6b69ac4ab7e))
* **spec:** token tiers have defaults, and an unused component token is an error ([e704e56](https://github.com/chrisgriffin/design-delta/commit/e704e568416261e42892a7780a00472a008bfd8e))

## [0.30.0](https://github.com/chrisgriffin/design-delta/compare/v0.29.0...v0.30.0) (2026-12-01)

### Features

* **decide:** put every open decision in front of its owner ([9cfc443](https://github.com/chrisgriffin/design-delta/commit/9cfc4430636c42c8a9eceea5a99cfd8371a10f01)), closes [#62](https://github.com/chrisgriffin/design-delta/issues/62)

### Bug Fixes

* **action:** run verify after a failed dock --check ([a8163be](https://github.com/chrisgriffin/design-delta/commit/a8163be5cef99f49f3b1652a7db65d5adf588701))
* **action:** run verify after a failed SARIF upload too ([e560fff](https://github.com/chrisgriffin/design-delta/commit/e560fff324c0644dfbc9a9f6e84af5e8e0ae194c))
* **decide:** keep earlier answers, gate done on rules that ran, route by owner ([cf4dad7](https://github.com/chrisgriffin/design-delta/commit/cf4dad701f21d83b8db26aa3fde3b83f916afa15))
* **dock:** read a folded, block or missing skill description from the frontmatter ([a592787](https://github.com/chrisgriffin/design-delta/commit/a592787a63d51204a7eb14141848d0824719ba97))
* **dock:** write a joined skill description as a quoted YAML string and read every multi-line form ([4229b4e](https://github.com/chrisgriffin/design-delta/commit/4229b4e64e262840fc8adc27503074977aaf646e))
* exempt only FLAG_SPEC from Knip and document the knip step ([482f957](https://github.com/chrisgriffin/design-delta/commit/482f95780111bf81956c5f00556b400e326de7a3))
* **init:** match a token category in its plural and camelCase forms ([34fdb3f](https://github.com/chrisgriffin/design-delta/commit/34fdb3f2c68b3a66fd0665dcdefda6ab0b1af9b1))
* **init:** suggest no css var prefix when the majority segment is a token category ([58c994d](https://github.com/chrisgriffin/design-delta/commit/58c994d17b683548cb3b76a81959de688f492222))
* **skills:** find prefix and glob config entries, and say what each names now ([6a2d3a3](https://github.com/chrisgriffin/design-delta/commit/6a2d3a35d730a86f333e6b7e79aa3792ce34ed20))
* **skills:** hand on every config entry the token skill's step 3 found ([d8ed04f](https://github.com/chrisgriffin/design-delta/commit/d8ed04f86b3b9cec6e862e0100f1909f991a2de7))
* **skills:** name the update case on the router's design-tool row ([95f4a0b](https://github.com/chrisgriffin/design-delta/commit/95f4a0b35f341ab4a264f93be0effca74685b1aa))
* **skills:** tell the router's code build from a design-tool build ([275bd7e](https://github.com/chrisgriffin/design-delta/commit/275bd7e0d2dfdfd8969a24c0ddbfd9f65fe4c2b2))

### Documentation

* **claude:** take the fleet's shared CLAUDE.md shape ([c9faa3e](https://github.com/chrisgriffin/design-delta/commit/c9faa3eeb55a5bc1bb65698fb45fb31452d78a01))
* **cli:** drop dock's stale template count and comma-join its stub lists ([ea84aa0](https://github.com/chrisgriffin/design-delta/commit/ea84aa0bb4a89d7e08b1562412f64c545748af64))
* point the last CLAUDE.md citations at the sections that hold them ([fa31ae8](https://github.com/chrisgriffin/design-delta/commit/fa31ae8a7238810604cbf809ef91af3f4f28e0c1))
* **rules:** say warn and review gate only under verify --fail-on ([35d1d73](https://github.com/chrisgriffin/design-delta/commit/35d1d73d41a32283c07f2964422d3c1499033d08))
* **spec:** design-delta decide puts every open decision in front of its owner ([4beebf0](https://github.com/chrisgriffin/design-delta/commit/4beebf0444c03e5f608b147ce8e15f7260792f23))
* **spec:** docs/cli.md's dock section gives the template count its own list gives ([2c97a1d](https://github.com/chrisgriffin/design-delta/commit/2c97a1ddae5503ef4146f9300dff678881ddfed2))
* **spec:** ignore Spec Kit bug reports under .specify/bugs/ ([404bcc0](https://github.com/chrisgriffin/design-delta/commit/404bcc0b1dc307cf43d5ba9c4e0a6d1fafd297e5))
* **spec:** run the decide Runnable line with NODE_OPTIONS set ([d1b08f3](https://github.com/chrisgriffin/design-delta/commit/d1b08f35426efc0ca6e57b8dd60c64d1f58f355e))
* **spec:** say the work adds the runnable test file ([f5099a9](https://github.com/chrisgriffin/design-delta/commit/f5099a978ad61586739bb9afe61c518c98d8f706))
* **spec:** test the two decide paths that write nothing ([dd05ea1](https://github.com/chrisgriffin/design-delta/commit/dd05ea1c0adea1664ac369cd5d8a3245785b23d8))
* **spec:** the rule reference says warn and review gate only under verify --fail-on ([ff10052](https://github.com/chrisgriffin/design-delta/commit/ff10052ffe8bd35620dc87c99e3f57382aafe374))
* **verify:** say a finding fails at or above --fail-on, not only at error ([186716a](https://github.com/chrisgriffin/design-delta/commit/186716a6306797290360886911b3d0bc7fea1260))

## [0.29.0](https://github.com/chrisgriffin/design-delta/compare/v0.28.0...v0.29.0) (2026-11-27)

### Features

* **dock:** make a design-delta version bump the whole skill update ([e81030c](https://github.com/chrisgriffin/design-delta/commit/e81030ca97ec6fb075d1f7482e1977c1c886f182))
* **skills:** add design-delta-adopt, a skill that adopts design-delta in an existing codebase ([9c7c3e2](https://github.com/chrisgriffin/design-delta/commit/9c7c3e248e011f8ea495cbb8b483b3039ecdd1de))
* **skills:** add design-delta-build-design, a component in the design tool from its contract ([8fc39ed](https://github.com/chrisgriffin/design-delta/commit/8fc39edd6f11d175b337142689a900d00986d79f))
* **skills:** add design-delta-token, a skill that adds, renames, deprecates and removes a token ([d6d41f2](https://github.com/chrisgriffin/design-delta/commit/d6d41f28e44a0d35993f62c78c2c197d534ef255))

### Bug Fixes

* **dock:** parse the router's frontmatter, check the docked dir, ignore line endings ([5f4b606](https://github.com/chrisgriffin/design-delta/commit/5f4b606f0b4ed8715715331034791595d80da382))
* **dock:** pin design-delta-adopt and route to it from the router ([36c269f](https://github.com/chrisgriffin/design-delta/commit/36c269ffd5eccb1acf68b6005f0db693ce0405d1))
* **dock:** pin design-delta-build-design and route to it from the router ([2909670](https://github.com/chrisgriffin/design-delta/commit/2909670da324c5e7d59e73121cbacd15db45a0e4)), closes [#59](https://github.com/chrisgriffin/design-delta/issues/59)
* **exemptions:** cover the other direction, token-unemitted to token-unreferenced ([7391d3b](https://github.com/chrisgriffin/design-delta/commit/7391d3bcbd4c51072b314aeb08c5e7345d460d24))
* **exemptions:** let a token-unreferenced exemption cover token-unemitted ([f2291e9](https://github.com/chrisgriffin/design-delta/commit/f2291e92b4397cf3ca478b29d3f6f13b7c1a828d))
* **skills:** close the design-build skill's false-clean and loop gaps ([ec1334d](https://github.com/chrisgriffin/design-delta/commit/ec1334dc291455ea1d8e53b856df6fb7e69d98d2))
* **skills:** correct the adopt skill's naming, usage, gate and config steps ([8caa081](https://github.com/chrisgriffin/design-delta/commit/8caa081eaf27749507aa7f91a3e9ef3d0ec5b5aa))
* **skills:** design-delta-token covers declarations, group clashes, mode sets and aliasing tokens ([065d108](https://github.com/chrisgriffin/design-delta/commit/065d108b51ecea2a57da810856444e9c9343f388))
* **styles:** compare a single-var shorthand like its longhand ([0218931](https://github.com/chrisgriffin/design-delta/commit/0218931b1ae585329780788eaad01903625ae7a6))
* **styles:** keep only the background declaration that wins the cascade ([267caab](https://github.com/chrisgriffin/design-delta/commit/267caabf51e8fd5f0f6142e5fff526eaa502fd33))
* **tokens:** report a string dimension instead of censusing "undefinedundefined" ([b79167c](https://github.com/chrisgriffin/design-delta/commit/b79167c0789cc062e465ae936f23c3a34579ff1c))
* **tokens:** say only a mode is lost when only a mode is unreadable ([da1955c](https://github.com/chrisgriffin/design-delta/commit/da1955ce20c5951378c8da6862d5ca21874b8f3f))

### Documentation

* **spec:** a packaged skill that adds, renames, deprecates and removes a token ([7f637fd](https://github.com/chrisgriffin/design-delta/commit/7f637fd77c33520de2d3c27c8350d57d5d424781))
* **spec:** a packaged skill that adopts design-delta in an existing codebase ([3547c55](https://github.com/chrisgriffin/design-delta/commit/3547c557415352543121bcca62781d7670bfa2ba))
* **spec:** a packaged skill that builds a component in the design tool from its contract ([0cf7cc5](https://github.com/chrisgriffin/design-delta/commit/0cf7cc51458f5ba09d5f794e9d963f180e61fae8))
* **spec:** make a design-delta version bump the whole skill update ([1b593de](https://github.com/chrisgriffin/design-delta/commit/1b593deced233b7300991611fa09680a25eb8dbc))

## [0.28.0](https://github.com/chrisgriffin/design-delta/compare/v0.27.0...v0.28.0) (2026-11-23)

### Features

* **audit:** add --contract to scope the report to one component, and have init write every linked skill stub ([b87ab91](https://github.com/chrisgriffin/design-delta/commit/b87ab91a2783fde739c8c2bf6cb433a75912e719))
* **skills:** add design-delta-author, a skill that authors a component's contract ([58478ee](https://github.com/chrisgriffin/design-delta/commit/58478eef133af9a4ccd7949b1ab06c646f5ceff4))
* **skills:** add design-delta-build, a skill that builds a component from its contract ([61d13de](https://github.com/chrisgriffin/design-delta/commit/61d13de572cbff6764995baf8b6454c1920e9051))
* **skills:** add design-delta-docs, a component's documentation page from its contract ([58c8c9a](https://github.com/chrisgriffin/design-delta/commit/58c8c9a3e745997c1db02199e1d22aefafbb8dd4))
* **skills:** add design-delta-refresh, a skill that refreshes the design-side snapshot ([5c4d745](https://github.com/chrisgriffin/design-delta/commit/5c4d7452665fe2b0499ad7700bd1fa76698b00bc))
* **skills:** add design-delta-resolve, a skill that works down drift across a project ([764f023](https://github.com/chrisgriffin/design-delta/commit/764f023bbc5ed65e91a39bd61579325928d1c03d))

### Bug Fixes

* **audit:** keep token findings out of --contract scope and name a contract that failed to load ([5a0f9d0](https://github.com/chrisgriffin/design-delta/commit/5a0f9d0405e938eaf81d3faff8a1c63941173d0a))
* **deps:** override glob onto 14 beside minimatch 11 ([8ca080a](https://github.com/chrisgriffin/design-delta/commit/8ca080aafb1ae4d67f478d99b614ac2e368144af))
* **deps:** resolve minimatch past GHSA-g3hv-75wg-m249 ([968f0b6](https://github.com/chrisgriffin/design-delta/commit/968f0b6fac09e4d2664f0634c6818d237de9da51))
* describe design-delta as it is released in the npm description and README status ([222bff9](https://github.com/chrisgriffin/design-delta/commit/222bff98b42d2bc4ed98ec1c5e9d42d0cb67fe36))
* drop tracker issue numbers from rule descriptions ([84e284d](https://github.com/chrisgriffin/design-delta/commit/84e284d5d3ba4a0eb32af684bbf1ad65524ec34d))
* drop tracker issue numbers from shipped schemas and reference docs ([a6a5a2e](https://github.com/chrisgriffin/design-delta/commit/a6a5a2e45d463f973de1256a0549a049cf5e47c6))
* name design-delta as the owner of every ADR a consumer reads ([f4b1616](https://github.com/chrisgriffin/design-delta/commit/f4b1616913df33acb3e7284fb6d149aa821fe498))
* say the README's npm install works once the package is on npm ([47b0be5](https://github.com/chrisgriffin/design-delta/commit/47b0be556a29529246c03cf5d4f3044c3b889f53))
* **schema:** attribute every ADR the shipped schemas and doctor skill cite ([fe8b78f](https://github.com/chrisgriffin/design-delta/commit/fe8b78fdef57e64503785ecec5f1c4a1df034375))
* **schema:** drop tracker refs from consumer-read config text ([083faac](https://github.com/chrisgriffin/design-delta/commit/083faacdad63fe83ad36854a45365932d93cce0b))
* **skills:** answer the evaluator's findings on the resolve and refresh skills ([d57a231](https://github.com/chrisgriffin/design-delta/commit/d57a231f31d75c825e566d730b0c1e347866252f))
* **skills:** check diagnostics for an invalid contract and loop only on code-clearable findings ([9e26dce](https://github.com/chrisgriffin/design-delta/commit/9e26dceddace7fd5e6da84dc726299a3aa268ebf))
* **skills:** close the docs skill's gaps the evaluator found ([0ce3ede](https://github.com/chrisgriffin/design-delta/commit/0ce3ede4c5beb32150faeda874be7b2541f9405f))
* **skills:** give each doctor run its own temporary directory and always remove it ([6db8f2e](https://github.com/chrisgriffin/design-delta/commit/6db8f2eadb83c2265b390a77a22d93ed4bbe90c3))
* **skills:** make the refresh skill's ingest, skip and comparison steps match the engine ([10b49b5](https://github.com/chrisgriffin/design-delta/commit/10b49b5e7fd028db249f4ad8d66ea795294d586a))
* **skills:** quote the doctor's run directory and catch $TMPDIR paths ([e640dc3](https://github.com/chrisgriffin/design-delta/commit/e640dc358205389c23b12dd27bf80aba70cc1118))
* **skills:** validate only the new contract and expect design-side findings ([f6baaa5](https://github.com/chrisgriffin/design-delta/commit/f6baaa5e0e3e5de4a5c9764a9f6fbbab7d296863))
* the gate lints again, and it is one command ([2668c6a](https://github.com/chrisgriffin/design-delta/commit/2668c6a20588aeeb55f6a6ca57b0cdf8d30cddec))

### Documentation

* **adr:** restore ADR-005, why a component binding a primitive is drift ([a3ef206](https://github.com/chrisgriffin/design-delta/commit/a3ef20631a7cbaab6e7f59d8d4856b5c8deadd17))
* **adr:** scope the ADR-005 sentence to when no skip applies ([4f53837](https://github.com/chrisgriffin/design-delta/commit/4f53837df37370d11cd6d560976b1325bc15c90d))
* name only the CI checks this repo runs, by their real job ids ([e929b92](https://github.com/chrisgriffin/design-delta/commit/e929b9249ee77a50f5799c0c9ba1dd3ef0505c98))
* **readme:** qualify verify's error gate as the default ([2456a17](https://github.com/chrisgriffin/design-delta/commit/2456a175c83119ada3c48264cfa8b26099dbfcab))
* **readme:** say design-delta is on npm ([8064601](https://github.com/chrisgriffin/design-delta/commit/8064601393eb4500937ffc14e8305a8f55db3943))
* **readme:** say verify's --fail-on can gate on warn and review findings ([d73a133](https://github.com/chrisgriffin/design-delta/commit/d73a133c5e711b1b3b90e96143ffdbec1633f154))
* say npm run verify skips the CLAUDE.md budget ([dddfd08](https://github.com/chrisgriffin/design-delta/commit/dddfd08ed76367861169dd2272d3bc8031ccb8c3))
* say when the Node 24/26 jobs run, and name the CLAUDE.md budget ([c093ec5](https://github.com/chrisgriffin/design-delta/commit/c093ec5989f428fb819e857f5785fad02d8ab31d))
* **spec:** a packaged skill that authors a component's contract ([b347dc4](https://github.com/chrisgriffin/design-delta/commit/b347dc46eb9f506cdcc7cb6cf1f96ab7eced70f6))
* **spec:** a packaged skill that builds a component from its contract ([ff8f260](https://github.com/chrisgriffin/design-delta/commit/ff8f26091033557f46836c2c3eacc11eb7b8bd69))
* **spec:** a packaged skill that refreshes the design-side snapshot ([4ea06d0](https://github.com/chrisgriffin/design-delta/commit/4ea06d0434e73f854935363f6f3a49da73dc9863))
* **spec:** a packaged skill that works down drift across a project ([5e0fc65](https://github.com/chrisgriffin/design-delta/commit/5e0fc657c3100d621a6b1e8dd97de9d5a8992ccf))
* **spec:** a packaged skill that writes a component's documentation page from its contract ([8c47d7b](https://github.com/chrisgriffin/design-delta/commit/8c47d7baafc1918ff0184791cd6beb4b15abf4bb))
* **spec:** audit --contract scopes the output to one component, and init writes every linked skill stub ([089afaf](https://github.com/chrisgriffin/design-delta/commit/089afaffd6da1a2c6394339209520a425848ea0f))
* **spec:** every ADR this engine names in a consumer-read string says which package owns it ([79eb1ef](https://github.com/chrisgriffin/design-delta/commit/79eb1ef0d13998f9f84ec28def8b26b5d3a68036))
* **spec:** make the runnable line a single red command, not a compound claim ([8dd362c](https://github.com/chrisgriffin/design-delta/commit/8dd362cbef6c834dba86783cafd0bd947ca47272))
* **spec:** make the runnable line observable, and count both scaffold notes ([edf5c9f](https://github.com/chrisgriffin/design-delta/commit/edf5c9fe607a0a7d4543917dfb8dff5b387ff466))
* **spec:** restore the accepted decision record this engine still implements but no longer carries ([a47fbf8](https://github.com/chrisgriffin/design-delta/commit/a47fbf8b4c6d210231e47e4f35b5c6f09a4c3155))
* **spec:** runnable line names a path that exists, so the Ready gate can read it ([304b150](https://github.com/chrisgriffin/design-delta/commit/304b1504cf8123cbedaad1ea2fbfebba55731b5a))
* **spec:** the doctor skill works in a unique temporary directory per run ([e91f4ee](https://github.com/chrisgriffin/design-delta/commit/e91f4ee0501476d26251cf7b1b4ae65c680a6dcc))
* **spec:** the gate lints again, and it is one command ([804a89a](https://github.com/chrisgriffin/design-delta/commit/804a89a9bbbc5cd1d50848386274f4d70fb5e73f))
* **spec:** the npm description and README status describe design-delta as it is released ([dc71ef2](https://github.com/chrisgriffin/design-delta/commit/dc71ef2d0798ac43e7ded3ed817fa722d63ca14d))
* **spec:** the README says --fail-on can make verify gate on warn and review findings ([8b362b2](https://github.com/chrisgriffin/design-delta/commit/8b362b23da62434683f177d3de6bf69b61189741))
* **spec:** the README says design-delta is on npm ([455f529](https://github.com/chrisgriffin/design-delta/commit/455f5291868037d3526f14c5b92e46516bcca54f))
* **spec:** the reviewer checklist, answered ([ae5ea1e](https://github.com/chrisgriffin/design-delta/commit/ae5ea1e4c29487a069295a32e5c87df4ac39d9b7))

## 0.27.0 (2026-11-07)

### Features

* the engine's source at 0.26.0, renamed design-delta and wired to npm ([5f15425](https://github.com/chrisgriffin/design-delta/commit/5f154252784d6d8aa47895f3412081be65804e5b))

### Bug Fixes

* **source:** drop personal attributions, and say what the copy is ([8fddfed](https://github.com/chrisgriffin/design-delta/commit/8fddfed84c177a5c1fb26f17c317035266f1197b))

### Documentation

* **spec:** design-delta is the engine's source at 0.26.0, renamed and released to npm ([e9558f8](https://github.com/chrisgriffin/design-delta/commit/e9558f8e1c1102d5b5eb1c48ee850acdfdce834f))
