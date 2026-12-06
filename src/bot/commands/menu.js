case 'menu': {
    const crypto = require('crypto');

    const CATEGORIES = [
        {
            id: 'cat_usuario',
            title: '👤 USUARIO',
            description: 'Comandos para usuarios',
            commands: [
                'menu',
                'perfil',
                'ping',
                'info'
            ]
        },
        {
            id: 'cat_descargas',
            title: '📥 DESCARGAS',
            description: 'Comandos de descarga',
            commands: [
                'play',
                'tiktok',
                'instagram',
                'facebook',
                'mediafire'
            ]
        },
        {
            id: 'cat_creacion',
            title: '🎨 CREACIÓN',
            description: 'Comandos de creación',
            commands: [
                'sticker',
                'wm',
                'emojimix',
                'attp'
            ]
        },
        {
            id: 'cat_conversion',
            title: '🔄 CONVERSIÓN',
            description: 'Comandos de conversión',
            commands: [
                'toimg',
                'tomp3',
                'tovn',
                'tourl'
            ]
        },
        {
            id: 'cat_grupos',
            title: '👥 GRUPOS',
            description: 'Comandos para administradores',
            commands: [
                'tagall',
                'hidetag',
                'kick',
                'add',
                'promote',
                'demote'
            ]
        },
        {
            id: 'cat_owner',
            title: '👑 OWNER',
            description: 'Comandos exclusivos del propietario',
            ownerOnly: true,
            commands: [
                'eval',
                'exec',
                'setprefix',
                'addowner',
                'delowner'
            ]
        }
    ];

    const owner = isOwner(m);

    const visibleCategories = CATEGORIES.filter(category =>
        !category.ownerOnly || owner
    );

    const selectedCategory = args[0]
        ? visibleCategories.find(category =>
            category.id === args[0]
        )
        : null;

    // Si se seleccionó una categoría, mostrar sus comandos.
    if (selectedCategory) {
        const commandList = selectedCategory.commands
            .map((cmd, index) =>
                `${index + 1}. ${config.prefix || '.'}${cmd}`
            )
            .join('\n');

        return m.reply(
            `╭━━〔 ${selectedCategory.title} 〕━━╮\n\n` +
            `${selectedCategory.description}\n\n` +
            `${commandList}\n\n` +
            `╰━━━━━━━━━━━━━━━━━━╯`
        );
    }

    const info = [
        ['ITEM', 'DETAIL'],
        ['Nama Bot', 'Base - Wa'],
        ['Developer', 'Satz'],
        ['Telegram', 't.me/iamsatzZX'],
        ['Type', 'Case'],
        ['Verification', 'True']
    ];

    const makeWidget = (category) => ({
        __typename: 'GenAI3PExtWidgetPrimitive',

        header: {
            __typename: 'GenAI3PExtWidgetStandardHeader',
            title: category.title
        },

        body: {
            __typename: 'GenAI3PExtCalendarEventList',

            ctas: [{
                label: '📂 ABRIR CATEGORÍA',
                state: 'PENDING',
                kind: 'OTHER',
                tool_call_id: crypto.randomBytes(8).toString('hex'),

                toast: {
                    label: 'Categoría seleccionada',
                    __typename: 'GenAI3PExtWidgetToast'
                },

                __typename: 'GenAI3PExtWidgetCTA'
            }],

            sections: []
        }
    });

    const rich = new MB.AIRich(conn)
        .setTitle('SPECTER DATA')
        .setFooter('Selecciona una categoría para ver los comandos')
        .addTable(info)
        .addFooterAction({
            cta_text: 'Visit GitHub',
            cta_type: 'OPEN_URL',
            cta_url: 'https://github.com/SatzNuxil',
            __typename: 'GenAIFooterActionPrimitive'
        });

    rich.addSection({
        __typename: 'GenAIUnifiedResponseSection',

        view_model: {
            __typename: 'GenAIHScrollLayoutViewModel',

            primitives: visibleCategories.map(makeWidget)
        }
    });

    await rich.send(m.chat);
}
break;
      
