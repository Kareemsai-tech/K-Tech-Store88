const fs = require('fs');
const path = require('path');

// قراءة بيانات المنتجات
const getProducts = () => {
  try {
    const dataPath = path.join(process.cwd(), 'data', 'products.json');
    const data = fs.readFileSync(dataPath, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading products data:', error);
    return { products: [] };
  }
};

// حفظ بيانات المنتجات
const saveProducts = (data) => {
  try {
    const dataPath = path.join(process.cwd(), 'data', 'products.json');
    fs.writeFileSync(dataPath, JSON.stringify(data, null, 2));
    return true;
  } catch (error) {
    console.error('Error saving products data:', error);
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
    const data = getProducts();

    switch (httpMethod) {
      case 'GET': {
        // استخراج ID من المسار
        const pathParts = requestPath.split('/');
        const productId = pathParts[pathParts.length - 1];

        if (productId && productId !== 'products') {
          // الحصول على منتج واحد
          const product = data.products.find(p => p.id === productId);
          if (!product) {
            return {
              statusCode: 404,
              headers,
              body: JSON.stringify({ error: 'المنتج غير موجود' })
            };
          }
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify(product)
          };
        }

        // الحصول على جميع المنتجات مع الفلترة والبحث
        let products = [...data.products];
        
        if (queryStringParameters) {
          const { 
            category, 
            brand, 
            featured, 
            onSale, 
            search, 
            minPrice, 
            maxPrice, 
            sortBy,
            limit,
            page 
          } = queryStringParameters;

          // فلترة حسب الفئة
          if (category) {
            products = products.filter(p => p.category === category);
          }

          // فلترة حسب العلامة التجارية
          if (brand) {
            products = products.filter(p => p.brand === brand);
          }

          // فلترة المنتجات المميزة
          if (featured === 'true') {
            products = products.filter(p => p.featured === true);
          }

          // فلترة المنتجات في التخفيضات
          if (onSale === 'true') {
            products = products.filter(p => p.onSale === true);
          }

          // البحث
          if (search) {
            const searchTerm = search.toLowerCase();
            products = products.filter(p => 
              p.name.toLowerCase().includes(searchTerm) ||
              p.description.toLowerCase().includes(searchTerm) ||
              p.brand.toLowerCase().includes(searchTerm) ||
              p.category.toLowerCase().includes(searchTerm)
            );
          }

          // فلترة حسب السعر
          if (minPrice) {
            products = products.filter(p => p.price >= parseFloat(minPrice));
          }
          if (maxPrice) {
            products = products.filter(p => p.price <= parseFloat(maxPrice));
          }

          // الترتيب
          if (sortBy) {
            switch (sortBy) {
              case 'price-low':
                products.sort((a, b) => a.price - b.price);
                break;
              case 'price-high':
                products.sort((a, b) => b.price - a.price);
                break;
              case 'name':
                products.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
                break;
              case 'rating':
                products.sort((a, b) => b.rating - a.rating);
                break;
              case 'newest':
                products.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
                break;
            }
          }

          // التصفح بالصفحات
          const pageNum = parseInt(page) || 1;
          const limitNum = parseInt(limit) || 20;
          const startIndex = (pageNum - 1) * limitNum;
          const endIndex = startIndex + limitNum;
          
          const paginatedProducts = products.slice(startIndex, endIndex);
          
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
              products: paginatedProducts,
              totalProducts: products.length,
              currentPage: pageNum,
              totalPages: Math.ceil(products.length / limitNum),
              limit: limitNum
            })
          };
        }

        return {
          statusCode: 200,
          headers,
          body: JSON.stringify({ products })
        };
      }

      case 'POST': {
        // إضافة منتج جديد
        if (!body) {
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: 'بيانات المنتج مطلوبة' })
          };
        }

        const newProduct = JSON.parse(body);
        
        // إنشاء ID جديد
        const newId = (Math.max(...data.products.map(p => parseInt(p.id))) + 1).toString();
        newProduct.id = newId;
        newProduct.createdAt = new Date().toISOString();

        data.products.push(newProduct);
        
        if (saveProducts(data)) {
          return {
            statusCode: 201,
            headers,
            body: JSON.stringify(newProduct)
          };
        } else {
          return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ error: 'فشل في حفظ المنتج' })
          };
        }
      }

      case 'PUT': {
        // تحديث منتج
        const pathParts = requestPath.split('/');
        const productId = pathParts[pathParts.length - 1];

        if (!productId || !body) {
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: 'معرف المنتج وبياناته مطلوبة' })
          };
        }

        const updatedProduct = JSON.parse(body);
        const productIndex = data.products.findIndex(p => p.id === productId);

        if (productIndex === -1) {
          return {
            statusCode: 404,
            headers,
            body: JSON.stringify({ error: 'المنتج غير موجود' })
          };
        }

        data.products[productIndex] = { ...data.products[productIndex], ...updatedProduct };
        
        if (saveProducts(data)) {
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify(data.products[productIndex])
          };
        } else {
          return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ error: 'فشل في تحديث المنتج' })
          };
        }
      }

      case 'DELETE': {
        // حذف منتج
        const pathParts = requestPath.split('/');
        const productId = pathParts[pathParts.length - 1];

        if (!productId) {
          return {
            statusCode: 400,
            headers,
            body: JSON.stringify({ error: 'معرف المنتج مطلوب' })
          };
        }

        const productIndex = data.products.findIndex(p => p.id === productId);
        if (productIndex === -1) {
          return {
            statusCode: 404,
            headers,
            body: JSON.stringify({ error: 'المنتج غير موجود' })
          };
        }

        data.products.splice(productIndex, 1);
        
        if (saveProducts(data)) {
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify({ message: 'تم حذف المنتج بنجاح' })
          };
        } else {
          return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ error: 'فشل في حذف المنتج' })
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