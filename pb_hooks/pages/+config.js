const { isDevEnv } = require(`${__hooks}/pages/utils/pocket.js`)

module.exports = function (api) {
    return {
        plugins: [
            {
                name: 'pocketpages-plugin-js-sdk',
                options: {
                    // Use the regular SDK instead of JSVM
                    sdk: 'pocketbase',
                },
            },
            'pocketpages-plugin-ejs',
            `${__hooks}/pages/utils/statusResponderPlugin.js`,
        ],
        debug:
            isDevEnv() ||
            (typeof process !== 'undefined' && process?.env?.DEBUG === 'true'),
    }
}
