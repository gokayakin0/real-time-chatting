const User = require('../models/User');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const Message = require('../models/Message');
const Conversation = require('../models/Conversation');

// Kullanıcı kaydı
exports.register = async (req, res) => {
    const { username, password } = req.body;

    // Kullanıcı var mı kontrol et
    const existingUser = await User.findOne({ username });
    if (existingUser) {
        return res.status(400).json({ message: 'Kullanıcı adı zaten alınmış' });
    }

    try {
        // Şifreyi hashle
        const hashedPassword = await bcrypt.hash(password, 10);

        // Yeni kullanıcı oluştur
        const newUser = new User({
            username,
            password: hashedPassword,
        });

        await newUser.save();
        res.status(201).json({ message: 'Kullanıcı başarıyla kaydedildi' });
    } catch (error) {
        res.status(500).json({ message: 'Kayıt hatası', error });
    }
};

// Kullanıcı girişi
exports.login = async (req, res) => {
    const { username, password } = req.body;

    try {
        // Kullanıcıyı bul
        const user = await User.findOne({ username });
        if (!user) {
            return res.status(400).json({ message: "Kullanıcı bulunamadı" });
        }

        // Şifreyi karşılaştır
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: "Şifre hatalı" });
        }

        // JWT tokenı oluştur
        const token = jwt.sign({ id: user._id, username: user.username }, process.env.JWT_SECRET, { expiresIn: '1h' });

        // Başarılı giriş işlemleri
        res.status(200).json({ message: "Giriş başarılı", token });
    } catch (error) {
        res.status(500).json({ message: "Giriş hatası", error });
    }
};

// İki kullanıcı arasındaki konuşmayı oluştur veya bul
exports.createOrFindConversation = async (req, res) => {
    const { username } = req.body;
    const currentUsername = req.user.username;

    try {
        let conversation = await Conversation.findOne({
            participants: { $all: [currentUsername, username] }
        });

        if (!conversation) {
            conversation = new Conversation({
                type: 'private',
                participants: [currentUsername, username]
            });
            await conversation.save();
        }

        res.status(200).json({ conversationId: conversation._id });
    } catch (error) {
        res.status(500).json({ message: 'Konuşma oluşturulurken veya bulunurken hata oluştu', error });
    }
};

// Kullanıcıya ait konuşmaları al
exports.getConversations = async (req, res) => {
  const username = req.user.username;

  try {
    // Kullanıcının dahil olduğu tüm konuşmaları al ve son mesaj tarihine göre sırala
    const conversations = await Conversation.find({ participants: username }).sort({ lastMessageTimestamp: -1 });

    // Frontend için doğru yapılandırmayı sağlayın
    const formattedConversations = conversations.map(conversation => {
      if (conversation.type === 'group') {
        return {
          conversationId: conversation._id,
          type: 'group',
          name: conversation.name,
          lastMessageTimestamp: conversation.lastMessageTimestamp
        };
      } else if (conversation.type === 'private') {
        const participant = conversation.participants.find(part => part !== username);
        return {
          conversationId: conversation._id,
          type: 'private',
          username: participant || 'Unnamed User',
          lastMessageTimestamp: conversation.lastMessageTimestamp
        };
      }
    });

    res.status(200).json({ conversations: formattedConversations });
  } catch (error) {
    console.error('Error fetching conversations:', error);
    res.status(500).json({ message: 'Konuşmalar getirilirken hata oluştu', error });
  }
};


//Kullanıcı ve Grup araması
exports.searchUsers = async (req, res) => {
  let searchTerm = req.query.username ? req.query.username.trim() : "";
  const currentUsername = req.user.username;

  console.log("DEBUG: Alınan Arama Terimi:", searchTerm);
  console.log("DEBUG: Mevcut Kullanıcı:", currentUsername);

  // Eğer arama terimi boşsa, işlem yapmaya gerek yok
  if (!searchTerm) {
    console.log("DEBUG: Arama terimi boş, kullanıcı yok.");
    return res.status(200).json({ users: [], groups: [] });
  }

  try {
    // Arama terimine uygun kullanıcıları bul
    const regex = new RegExp(searchTerm, 'i'); // Büyük/küçük harf duyarsız

    console.log("DEBUG: Oluşturulan Regex:", regex);

    const users = await User.find({
      username: { $regex: regex },  // Kullanıcı adı arama terimi ile eşleşenleri filtrele
      _id: { $ne: req.user.id }     // Mevcut kullanıcıyı hariç tut
    }).select('username _id');

    // Mevcut kullanıcıyı kontrol et ve regex ile uyuyorsa ekle
    if (regex.test(currentUsername)) {
      users.push({ username: currentUsername, _id: req.user.id });
    }

    // Arama terimine uygun grupları bul
    const userGroups = await Conversation.find({
      participants: { $in: [currentUsername] }, // Sadece kullanıcının katıldığı grupları sorgula
      type: 'group',                           // Yalnızca grup türündeki konuşmaları al
      name: { $regex: regex }                  // Grup ismi arama terimi ile eşleşenleri filtrele
    }).select('name _id');

    console.log("DEBUG: Bulunan Kullanıcı Sayısı:", users.length);
    console.log("DEBUG: Bulunan Kullanıcılar:", users);
    console.log("DEBUG: Bulunan Grup Sayısı:", userGroups.length);
    console.log("DEBUG: Bulunan Gruplar:", userGroups);

    // JSON yanıtı, mevcut kullanıcıyı sadece arama terimine uygunsa ekler
    return res.status(200).json({ users, groups: userGroups });
  } catch (error) {
    console.error("DEBUG: Kullanıcılar ve gruplar aranırken hata oluştu:", error);
    return res.status(500).json({ message: 'Arama hatası', error });
  }
};



// Tüm kullanıcıları listele
exports.getAllUsers = async (req, res) => {
    try {
        const users = await User.find({}).select('username _id'); // Sadece username ve _id bilgilerini alıyoruz
        res.status(200).json({ users });
    } catch (error) {
        console.error("DEBUG: Kullanıcılar alınırken hata oluştu:", error);
        res.status(500).json({ message: 'Kullanıcılar alınırken hata oluştu', error });
    }
};

// Bireysel konuşmanın mesajlarını getir
exports.getPrivateMessages = async (req, res) => {
    const { conversationId } = req.params;

    try {
        const messages = await Message.find({ conversationId }).sort('timestamp');
        res.status(200).json({ messages });
    } catch (error) {
        res.status(500).json({ message: 'Bireysel mesajlar getirilirken hata oluştu', error });
    }
};


// Grup konuşmasının mesajlarını al
exports.getGroupMessages = async (req, res) => {
  const { groupId } = req.params;  // Parametrelerden grup ID'sini al
  console.log(`DEBUG: getGroupMessages called with groupId: ${groupId}`);

  try {
    const messages = await Message.find({ conversationId: groupId }).sort('timestamp');  // Belirli konuşmaya ait mesajları sırala
    console.log(`DEBUG: Fetched messages:`, messages);

    res.status(200).json({ messages });
  } catch (error) {
    console.error('Error getting group messages:', error);
    res.status(500).json({ message: 'Grup mesajları getirilirken hata oluştu', error });
  }
};


// Mesaj gönderme fonksiyonu
exports.sendMessage = async (req, res) => {
  const { conversationId, content } = req.body;
  const from = req.user.username;

  if (!conversationId || !content) {
    return res.status(400).json({ message: "Conversation ID and message content are required" });
  }

  try {
    let conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      // Yeni konuşma oluşturulması gerekiyorsa
      const participants = [from, to];
      conversation = new Conversation({ participants, type: 'private' });
      await conversation.save();
    }

    // Yeni mesajı oluştur ve kaydet
    const newMessage = new Message({
      conversationId,
      from,
      to: conversation.participants.find(participant => participant !== from),
      content,
      timestamp: new Date()
    });

    await newMessage.save();

    res.status(201).json({ newMessage });
  } catch (error) {
    res.status(500).json({ message: "Error sending message", error });
  }
};

// Grup konuşmasında mesaj gönder
exports.sendGroupMessage = async (req, res) => {
  const { groupId } = req.params;
  const { content } = req.body;
  const from = req.user.username;

  try {
    const group = await Conversation.findById(groupId);
    if (!group) {
      return res.status(404).json({ message: 'Group not found' });
    }

    const newMessage = new Message({
      conversationId: groupId, // Group ID olarak ayarladık
      from,
      content,
      timestamp: new Date(),
    });

    await newMessage.save();

    // Mesajı grup odasına yay
    io.to(groupId).emit('newMessage', {
      conversationId: groupId,
      from,
      content,
      timestamp: newMessage.timestamp,
    });

    res.status(201).json(newMessage);
  } catch (error) {
    res.status(500).json({ message: 'Failed to send message', error });
  }
};

  exports.getUserGroups = async (req, res) => {
    const currentUser = req.user.username;
  
    try {
      const groups = await Conversation.find({ participants: currentUser, type: 'group' })
        .populate('participants', 'username')
        .sort({ lastMessageTimestamp: -1 });
      res.status(200).json({ groups });
    } catch (error) {
      console.error('Error fetching user groups:', error);
      res.status(500).json({ message: 'Failed to fetch user groups', error });
    }
  };
  

  exports.createGroup = async (req, res) => {
    const { groupName, members } = req.body;
    const currentUsername = req.user.username;
  
    // Grup adı ve üyelerin varlığını kontrol et
    if (!groupName || !members || members.length < 1) {
      return res.status(400).json({ message: 'Group name and at least one member are required' });
    }
  
    try {
      // Yeni grup oluşturuluyor
      const newGroup = new Conversation({
        type: 'group',
        name: groupName,
        participants: [currentUsername, ...members], // Mevcut kullanıcıyı da ekliyoruz
        createdAt: new Date(),  // Grup oluşturulma tarihi
        lastMessageTimestamp: new Date(), // İlk mesaj tarihi
      });
  
      // Grubu veritabanına kaydet
      await newGroup.save();
  
      // Grup başarıyla oluşturuldu, grup ID'sini döndür
      res.status(201).json({ groupId: newGroup._id });
    } catch (error) {
      console.error('Error creating group:', error);
      res.status(500).json({ message: 'Failed to create group', error });
    }
  };
  
  
