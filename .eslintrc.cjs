module.exports = {
	root: true,
	parser: '@typescript-eslint/parser',
	parserOptions: {
		project: [
			'./apps/*/tsconfig.json',
			'./packages/*/tsconfig.json',
		],
		tsconfigRootDir: __dirname,
	},
	plugins: ['@typescript-eslint', 'react', 'react-hooks', 'jsx-a11y', '@stylistic'],
	extends: [
		'eslint:recommended',
		'plugin:@typescript-eslint/recommended',
		'plugin:react/recommended',
		'plugin:react-hooks/recommended',
		'plugin:jsx-a11y/recommended',
		'expo',
		'prettier',
	],
	rules: {
		'@stylistic/indent': ['error', 'tab', {SwitchCase: 1}],
		'no-mixed-spaces-and-tabs': 'off',
		'linebreak-style': ['off', 'unix'],
		quotes: ['off', 'double'],
		semi: ['error', 'always'],
		'brace-style': ['error', '1tbs'],
		'no-console': ['warn', {allow: ['warn', 'error']}],
		'no-var': 'error',
		'no-empty': ['error', {allowEmptyCatch: true}],
		'@typescript-eslint/no-explicit-any': 'warn',
		'@typescript-eslint/no-unused-vars': 'warn',
		'react/display-name': 'off',
		'react/no-unescaped-entities': 'off',
		'react/react-in-jsx-scope': 'off',
		'@typescript-eslint/no-empty-object-type': 'off'
	},
	overrides: [
		{files: ['**/*.ts', '**/*.tsx'], rules: {'react/prop-types': 'off'}},
	],
	ignorePatterns: [
		'**/node_modules/**',
		'**/.next/**',
		'**/.clerk/**',
		'**/.husky/**',
		'**/dist/**',
		'**/out/**',
		'**/coverage/**',
		'**/*.tsbuildinfo',
		'**/bun.lockb',
		'**/*.log',
		'**/.idea/**',
		'**/.vscode/**',
		'**/.DS_Store',
	],
	settings: {
		'import/resolver': {
			typescript: {project: ['./apps/*/tsconfig.json', './packages/*/tsconfig.json']},
		},
		react: {
			version: 'detect',
		},
	},
};
