const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

// قراءة بيانات الطلبات
const getOrders = () => {
  try {
    const dataPath = path.join(process.cwd(), 'data', 'orders.json');
    const data = fs.readFileSync(dataPath, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading orders data:', error);
    return { orders: [] };
  }
};

// حفظ بيانات الطلبات
const saveOrders = (data) => {
  try {
    const dataPath = path.join(process.cwd(), 'data', 'orders.json');
    fs.writeFileSync(dataPath, JSON.stringify(data, null, 2));
    return true;
  } catch (error) {
    console.error('Error saving orders data:', error);
    return false;
  }
};

exports.handler = async (event, context) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Content-Type': 'application/json'
  };

  // Handle preflight requests
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers,
      body: ''
    };
  }

  try {
    const { httpMethod, path: requestPath, queryStringParameters, body } = event;
    const data = getOrders();

    switch (httpMethod) {
      case 'GET': {
        // استخراج ID من المسار
        const pathParts = requestPath.split('/');
        const orderId = pathParts[pathParts.length - 1];

        if (orderId && orderId !== 'orders') {
          // الحصول على طلب واحد
          const order = data.orders.find(o => o.id === orderId);
          if (!order) {
            return {
              statusCode: 404,
              headers,
              body: JSON.stringify({ error: 'الطلب غير موجود' })
            };
          }
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify(order)
          };
        }

        // الحصول على جميع الطلبات مع الفلترة
        let orders = [...data.orders];
        
        if (queryStringParameters) {
          const { 
            status, 
            customerEmail, 
            dateFrom, 
            dateTo,
            sortBy,
            limit,
            page 
          } = queryStringParameters;

          // فلترة حسب الحالة
          if (status) {
            orders = orders.filter(o => o.status === status);
          }

          // فلترة حسب البريد الإلكتروني للعميل
          if (customerEmail) {
            orders = orders.filter(o => o.customerEmail === customerEmail);
          }

          // فلترة حسب التاريخ
          if (dateFrom) {
            orders = orders.filter(o => new Date(o.orderDate) >= new Date(dateFrom));
          }
          if (dateTo) {
            orders = orders.filter(o => new Date(o.orderDate) <= new Date(dateTo));
          }

          // الترتيب
          if (sortBy) {
            switch (sortBy) {
              case 'date-desc':
                orders.sort((a, b) => new Date(b.orderDate) - new Date(a.orderDate));
                break;
              case 'date-asc':
                orders.sort((a, b) => new Date(a.orderDate) - new Date(b.orderDate));
                break;
              case 'total-desc':
                orders.sort((a, b) => b.total - a.total);
                break;
              case 'total-asc':
                orders.sort((a, b) => a.total - b.total);
                break;
            }
          } else {
            // ترتيب افتراضي حسب التاريخ (الأحدث أولاً)
            orders.sort((a, b) => new Date(b.orderDate) - new Date(a.orderDate));
          }

          // التصفح بالصفحات
          const pageNum = parseInt(page) || 1;
          const limitNum = parseInt(limit) || 20;
          const startIndex = (pageNum - 1) * limitNum;
          const endIndex = startIndex + limitNum;
          
          const paginatedOrders = orders.slice(startIndex, endIndex);
          
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
              orders: paginatedOrders,
              totalOrders: orders.length,
              currentPage: pageNum,
              totalPages: Math.ceil(orders.length / limitNum),
              limit: limitNum
            })
          };
        }

        // ترتيب افتراضي
        orders.sort((a, b) => new Date(b.orderDate) - new Date(a.orderDate));

        return {
          statusCode: 200,
          headers,
          body: JSON.stringify({ orders })
        };
      }

      case 'POST': {
        // إنشاء طلب جديد
        if (!body) {
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: 'بيانات الطلب مطلوبة' })
          };
        }

        const newOrder = JSON.parse(body);
        
        // التحقق من البيانات المطلوبة
        if (!newOrder.customerName || !newOrder.customerEmail || !newOrder.items || newOrder.items.length === 0) {
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: 'بيانات الطلب غير كاملة' })
          };
        }

        // إنشاء ID جديد للطلب
        newOrder.id = `order_${uuidv4().substring(0, 8)}`;
        newOrder.orderDate = new Date().toISOString();

        // حساب المجموع إذا لم يكن موجوداً
        if (!newOrder.subtotal) {
          newOrder.subtotal = newOrder.items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        }

        // حساب الضريبة والشحن إذا لم يكونا موجودين
        if (!newOrder.shipping) {
          newOrder.shipping = newOrder.subtotal >= 500 ? 0 : 50;
        }
        if (!newOrder.tax) {
          newOrder.tax = Math.round((newOrder.subtotal + newOrder.shipping) * 0.14);
        }
        if (!newOrder.total) {
          newOrder.total = newOrder.subtotal + newOrder.shipping + newOrder.tax;
        }

        // تعيين حالة افتراضية
        if (!newOrder.status) {
          newOrder.status = 'جديد';
        }

        data.orders.push(newOrder);
        
        if (saveOrders(data)) {
          return {
            statusCode: 201,
            headers,
            body: JSON.stringify(newOrder)
          };
        } else {
          return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ error: 'فشل في حفظ الطلب' })
          };
        }
      }

      case 'PUT': {
        // تحديث طلب (غالباً لتغيير الحالة)
        const pathParts = requestPath.split('/');
        const orderId = pathParts[pathParts.length - 1];

        if (!orderId || !body) {
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: 'معرف الطلب وبياناته مطلوبة' })
          };
        }

        const updatedOrder = JSON.parse(body);
        const orderIndex = data.orders.findIndex(o => o.id === orderId);

        if (orderIndex === -1) {
          return {
            statusCode: 404,
            headers,
            body: JSON.stringify({ error: 'الطلب غير موجود' })
          };
        }

        // تحديث الطلب (نحتفظ بالبيانات الأساسية)
        data.orders[orderIndex] = { 
          ...data.orders[orderIndex], 
          ...updatedOrder,
          id: orderId, // نحافظ على المعرف
          orderDate: data.orders[orderIndex].orderDate // نحافظ على تاريخ الطلب الأصلي
        };
        
        if (saveOrders(data)) {
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify(data.orders[orderIndex])
          };
        } else {
          return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ error: 'فشل في تحديث الطلب' })
          };
        }
      }

      case 'DELETE': {
        // حذف طلب
        const pathParts = requestPath.split('/');
        const orderId = pathParts[pathParts.length - 1];

        if (!orderId) {
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: 'معرف الطلب مطلوب' })
          };
        }

        const orderIndex = data.orders.findIndex(o => o.id === orderId);
        if (orderIndex === -1) {
          return {
            statusCode: 404,
            headers,
            body: JSON.stringify({ error: 'الطلب غير موجود' })
          };
        }

        data.orders.splice(orderIndex, 1);
        
        if (saveOrders(data)) {
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify({ message: 'تم حذف الطلب بنجاح' })
          };
        } else {
          return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ error: 'فشل في حذف الطلب' })
          };
        }
      }

      default:
        return {
          statusCode: 405,
          headers,
          body: JSON.stringify({ error: 'طريقة غير مدعومة' })
        };
    }
  } catch (error) {
    console.error('Function error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'خطأ في الخادم الداخلي' })
    };
  }
};